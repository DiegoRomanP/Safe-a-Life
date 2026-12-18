import { describe, expect, it, vi } from 'vitest';
import { createWorkerLoop } from './worker-loop.js';
import type { OutboxProcessor } from './process-outbox.js';

function harness(options: { claimed?: number; sent?: number; failed?: number; retried?: number; skipped?: number; failProcessor?: boolean; maintenance?: () => Promise<unknown> } = {}) {
  let clock = 0;
  const logs: Array<[string, string, number]> = [];
  let expires = 0;
  const processor = {
    runOnce: async () => {
      if (options.failProcessor) throw new Error('canario-secreto');
      clock += 5;
      return {
        claimed: options.claimed ?? 0,
        sent: options.sent ?? 0,
        failed: options.failed ?? 0,
        retried: options.retried ?? 0,
        skipped: options.skipped ?? 0,
      };
    },
  } as unknown as OutboxProcessor;
  const loop = createWorkerLoop({
    processor, gateway: { expire: async () => { expires += 1; return { expired: 0, exhausted: 0 }; } }, pollMs: 1000, expireEveryMs: 60_000,
    now: () => clock, log: (event, code, durationMs) => logs.push([event, code, durationMs]),
    ...(options.maintenance ? { maintenance: { run: options.maintenance, everyMs: 600_000 } } : {}),
  });
  return { loop, logs, expires: () => expires, advance: (ms: number) => { clock += ms; } };
}

describe('mantenimiento del worker', () => {
  it('corre en el primer ciclo y luego cada 10 minutos, no en cada ciclo', async () => {
    let runs = 0;
    const { loop, advance } = harness({ maintenance: async () => { runs += 1; } });

    await loop.tick();
    await loop.tick();
    expect(runs).toBe(1);
    advance(601_000);
    await loop.tick();

    expect(runs).toBe(2);
  });

  it('un fallo del mantenimiento se registra por código y el bucle sigue', async () => {
    const { loop, logs } = harness({ maintenance: async () => { throw new Error('canario-secreto'); } });

    await expect(loop.tick()).resolves.toBeUndefined();

    expect(logs).toEqual([['worker.error', 'INTERNAL_ERROR', 5]]);
  });
});

describe('bucle del worker', () => {
  it('un ciclo con trabajo registra OK y sin trabajo SIN_TRABAJO, solo con evento, código y duración', async () => {
    const busy = harness({ claimed: 3 });
    const idle = harness();

    await busy.loop.tick();
    await idle.loop.tick();

    expect(busy.logs).toEqual([['worker.ciclo', 'OK', 5]]);
    expect(idle.logs).toEqual([['worker.ciclo', 'SIN_TRABAJO', 5]]);
  });

  it('un ciclo con fallos registra CON_FALLOS o PARCIAL en lugar de OK', async () => {
    const allFailed = harness({ claimed: 2, failed: 2 });
    const partial = harness({ claimed: 2, sent: 1, retried: 1 });

    await allFailed.loop.tick();
    await partial.loop.tick();

    expect(allFailed.logs).toEqual([['worker.ciclo', 'CON_FALLOS', 5]]);
    expect(partial.logs).toEqual([['worker.ciclo', 'PARCIAL', 5]]);
  });

  it('vence el outbox en el primer ciclo y luego cada 60 s, no en cada ciclo', async () => {
    const { loop, expires, advance } = harness();

    await loop.tick();
    await loop.tick();
    expect(expires()).toBe(1);
    advance(61_000);
    await loop.tick();

    expect(expires()).toBe(2);
  });

  it('un fallo del ciclo se registra por código sin mensaje y no lanza', async () => {
    const { loop, logs } = harness({ failProcessor: true });

    await expect(loop.tick()).resolves.toBeUndefined();

    expect(logs).toEqual([['worker.error', 'INTERNAL_ERROR', 0]]);
    expect(JSON.stringify(logs)).not.toContain('canario');
  });

  it('start y stop programan y detienen el bucle sin ciclos solapados', async () => {
    const { loop } = harness();

    loop.start();
    loop.start();
    loop.stop();

    await expect(loop.tick()).resolves.toBeUndefined();
  });

  it('stop espera a que termine el ciclo en curso y no programa otro (L4)', async () => {
    vi.useFakeTimers();
    try {
      let release!: () => void;
      let runs = 0;
      const processor = {
        runOnce: () => { runs += 1; return new Promise((resolve) => { release = () => resolve({ claimed: 1, sent: 1, failed: 0, retried: 0, skipped: 0 }); }); },
      } as unknown as OutboxProcessor;
      const loop = createWorkerLoop({ processor, gateway: { expire: async () => ({ expired: 0, exhausted: 0 }) }, pollMs: 1000, log: () => {} });

      loop.start();
      await vi.advanceTimersByTimeAsync(1000);
      let stopped = false;
      const stopping = loop.stop().then(() => { stopped = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(stopped).toBe(false);

      release();
      await stopping;
      await vi.advanceTimersByTimeAsync(5000);
      expect(stopped).toBe(true);
      expect(runs).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('el temporizador del bucle mantiene vivo el proceso (con unref, `npm run dev:worker` salía sin un solo ciclo)', () => {
    const timers: NodeJS.Timeout[] = [];
    const realSetTimeout = globalThis.setTimeout;
    const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((...args: Parameters<typeof setTimeout>) => {
      const timer = realSetTimeout(...args);
      timers.push(timer);
      return timer;
    }) as typeof setTimeout);
    const { loop } = harness();

    loop.start();
    spy.mockRestore();
    const alive = timers[0]?.hasRef();
    loop.stop();

    expect(alive).toBe(true);
  });
});
