import { describe, expect, it, vi } from 'vitest';
import { createQueryCache } from './query-cache.js';

describe('createQueryCache', () => {
  it('reutiliza respuestas vigentes y vuelve a consultar al vencer el TTL', async () => {
    let current = 1_000;
    const cache = createQueryCache(10, 500, () => current);
    const loader = vi.fn(async () => ({ count: 3 }));

    expect(await cache.getOrLoad('superadmin:hospitals', loader)).toEqual({ count: 3 });
    expect(await cache.getOrLoad('superadmin:hospitals', loader)).toEqual({ count: 3 });
    expect(loader).toHaveBeenCalledTimes(1);

    current = 1_600;
    expect(await cache.getOrLoad('superadmin:hospitals', loader)).toEqual({ count: 3 });
    expect(loader).toHaveBeenCalledTimes(2);
    expect(cache.stats()).toEqual({ hits: 1, misses: 2, size: 1 });
  });

  it('deduplica peticiones concurrentes y no cachea errores', async () => {
    const cache = createQueryCache();
    let resolvePending!: (v: string) => void;
    const inflightLoader = vi.fn(() => new Promise<string>((resolve) => { resolvePending = resolve; }));

    const p1 = cache.getOrLoad('k', inflightLoader);
    const p2 = cache.getOrLoad('k', inflightLoader);
    resolvePending('ok');
    expect(await Promise.all([p1, p2])).toEqual(['ok', 'ok']);
    expect(inflightLoader).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async () => { throw new Error('503'); });
    await expect(cache.getOrLoad('err', failing)).rejects.toThrow('503');
    await expect(cache.getOrLoad('err', failing)).rejects.toThrow('503');
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('invalida por prefijo y limpia completamente', async () => {
    const cache = createQueryCache();
    await cache.getOrLoad('superadmin:sites:h1', async () => ['s1']);
    await cache.getOrLoad('superadmin:configuration', async () => ({ ok: true }));

    expect(cache.invalidatePrefix('superadmin:sites:')).toBe(1);
    expect(cache.stats().size).toBe(1);

    cache.clear();
    expect(cache.stats().size).toBe(0);
  });
});
