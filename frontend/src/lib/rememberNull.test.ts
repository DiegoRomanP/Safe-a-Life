import { describe, expect, it } from 'vitest';
import { rememberNull } from './rememberNull.js';

describe('rememberNull', () => {
  it('tras un null no vuelve a pedir', async () => {
    let calls = 0;
    const load = rememberNull(async () => { calls += 1; return null; });
    await load();
    await expect(load()).resolves.toBeNull();
    expect(calls).toBe(1);
  });

  it('un resultado con datos se vuelve a pedir en cada llamada (recarga tras conflicto)', async () => {
    let calls = 0;
    const load = rememberNull(async () => { calls += 1; return { version: calls }; });
    await load();
    await expect(load()).resolves.toEqual({ version: 2 });
  });

  it('tras un error, la siguiente llamada vuelve a pedir', async () => {
    let calls = 0;
    const load = rememberNull(async () => { calls += 1; if (calls === 1) throw new Error('red'); return null; });
    await expect(load()).rejects.toThrow('red');
    await expect(load()).resolves.toBeNull();
    expect(calls).toBe(2);
  });

  it('dos llamadas concurrentes comparten la petición en vuelo y solo llaman una vez a load', async () => {
    let calls = 0;
    let resolveLoad!: (value: { ok: boolean } | null) => void;
    const load = rememberNull(() => {
      calls += 1;
      return new Promise<{ ok: boolean } | null>((resolve) => {
        resolveLoad = resolve;
      });
    });

    const first = load();
    const second = load();
    expect(calls).toBe(1);

    resolveLoad(null);
    await expect(Promise.all([first, second])).resolves.toEqual([null, null]);
    await expect(load()).resolves.toBeNull();
    expect(calls).toBe(1);
  });

  it('dos llamadas concurrentes con resultado no nulo llaman una vez y permiten recargar después', async () => {
    let calls = 0;
    let resolveLoad!: (value: { version: number } | null) => void;
    const load = rememberNull(() => {
      calls += 1;
      if (calls === 1) {
        return new Promise<{ version: number } | null>((resolve) => {
          resolveLoad = resolve;
        });
      }
      return Promise.resolve({ version: calls });
    });

    const first = load();
    const second = load();
    expect(calls).toBe(1);

    resolveLoad({ version: 1 });
    await expect(Promise.all([first, second])).resolves.toEqual([{ version: 1 }, { version: 1 }]);
    await expect(load()).resolves.toEqual({ version: 2 });
    expect(calls).toBe(2);
  });

  it('un error en vuelo no cachea missing ni conserva la promesa fallida, y permite reintentar', async () => {
    let calls = 0;
    let rejectLoad!: (reason?: unknown) => void;
    const load = rememberNull(() => {
      calls += 1;
      if (calls === 1) {
        return new Promise<null>((_, reject) => {
          rejectLoad = reject;
        });
      }
      return Promise.resolve(null);
    });

    const first = load();
    const second = load();
    expect(calls).toBe(1);

    rejectLoad(new Error('fallo de red'));
    await expect(first).rejects.toThrow('fallo de red');
    await expect(second).rejects.toThrow('fallo de red');
    await expect(load()).resolves.toBeNull();
    expect(calls).toBe(2);
  });
});
