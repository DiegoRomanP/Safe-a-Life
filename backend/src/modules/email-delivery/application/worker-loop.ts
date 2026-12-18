import type { OutboxGateway } from './outbox.ports.js';
import type { OutboxProcessor } from './process-outbox.js';

export interface WorkerLoopDependencies {
  readonly processor: OutboxProcessor;
  readonly gateway: Pick<OutboxGateway, 'expire'>;
  readonly pollMs: number;
  /** Cada cuánto vencer lo pasado de not_after (por defecto 60 s). */
  readonly expireEveryMs?: number;
  readonly now?: () => number;
  /** Tarea periódica de mantenimiento (purgas). Un fallo se registra por código y no detiene el bucle. */
  readonly maintenance?: Readonly<{ run: () => Promise<unknown>; everyMs: number }>;
  /** Solo evento, código y duración: nunca destinatario, asunto ni token. */
  readonly log: (event: 'worker.ciclo' | 'worker.error', code: string, durationMs: number) => void;
}

function cycleCode(summary: Awaited<ReturnType<OutboxProcessor['runOnce']>>): string {
  if (summary.claimed === 0) return 'SIN_TRABAJO';
  if (summary.failed === 0 && summary.retried === 0 && summary.skipped === 0) return 'OK';
  return summary.sent > 0 ? 'PARCIAL' : 'CON_FALLOS';
}

/**
 * Bucle del worker. `tick` es una iteración (probable sin temporizadores); `start`/`stop` la repiten sin solaparse.
 * Un fallo de un ciclo se registra por código y el bucle continúa en el siguiente.
 */
export function createWorkerLoop({ processor, gateway, pollMs, expireEveryMs = 60_000, now = Date.now, log, maintenance }: WorkerLoopDependencies) {
  let lastExpire = Number.NEGATIVE_INFINITY;
  let lastMaintenance = Number.NEGATIVE_INFINITY;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> | undefined;
  let stopped = true;

  async function tick(): Promise<void> {
    const started = now();
    try {
      const summary = await processor.runOnce();
      if (started - lastExpire >= expireEveryMs) {
        lastExpire = started;
        await gateway.expire();
      }
      if (maintenance && started - lastMaintenance >= maintenance.everyMs) {
        lastMaintenance = started;
        await maintenance.run();
      }
      log('worker.ciclo', cycleCode(summary), now() - started);
    } catch {
      log('worker.error', 'INTERNAL_ERROR', now() - started);
    }
  }

  function schedule(): void {
    if (stopped) return;
    timer = setTimeout(async () => {
      if (current) return;
      current = tick();
      try {
        await current;
      } finally {
        current = undefined;
        schedule();
      }
    }, pollMs);
  }

  return Object.freeze({
    tick,
    start(): void {
      if (!stopped) return;
      stopped = false;
      schedule();
    },
    /** Detiene el bucle y resuelve cuando termina el ciclo en curso (apagado ordenado, L4). */
    async stop(): Promise<void> {
      stopped = true;
      if (timer) clearTimeout(timer);
      await current;
    },
  });
}
