import { describe, expect, it } from 'vitest';
import { createMemoryTtlCache } from './ttl-cache.js';

describe('createMemoryTtlCache', () => {
  it('devuelve undefined en fallos y almacena hasta expirar el TTL', () => {
    let current = 1_000;
    const cache = createMemoryTtlCache({ maxEntries: 10, defaultTtlMs: 500, now: () => current });

    expect(cache.get('k1')).toBeUndefined();
    cache.set('k1', { ok: true });
    expect(cache.get<{ ok: boolean }>('k1')).toEqual({ ok: true });

    current = 1_499;
    expect(cache.get<{ ok: boolean }>('k1')).toEqual({ ok: true });

    current = 1_500;
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.stats()).toEqual({ hits: 2, misses: 2, evictions: 0, size: 0, hitRate: 0.5 });
  });

  it('evicta la entrada menos recientemente usada al superar maxEntries', () => {
    const current = 100;
    const cache = createMemoryTtlCache({ maxEntries: 2, defaultTtlMs: 1_000, now: () => current });

    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get<number>('a')).toBe(1);

    cache.set('c', 3);
    expect(cache.get<number>('b')).toBeUndefined();
    expect(cache.get<number>('a')).toBe(1);
    expect(cache.get<number>('c')).toBe(3);
    expect(cache.stats().evictions).toBe(1);
  });

  it('elimina por prefijo y limpia completamente', () => {
    const cache = createMemoryTtlCache({ maxEntries: 10, defaultTtlMs: 1_000 });
    cache.set('inst:hospitals:1', 'h1');
    cache.set('inst:hospitals:2', 'h2');
    cache.set('inst:config:1', 'c1');

    expect(cache.deleteByPrefix('inst:hospitals:')).toBe(2);
    expect(cache.get('inst:hospitals:1')).toBeUndefined();
    expect(cache.get('inst:config:1')).toBe('c1');

    cache.clear();
    expect(cache.get('inst:config:1')).toBeUndefined();
  });

  it('rechaza parametros de capacidad o TTL invalidos', () => {
    expect(() => createMemoryTtlCache({ maxEntries: 0 })).toThrow(RangeError);
    expect(() => createMemoryTtlCache({ defaultTtlMs: 0 })).toThrow(RangeError);
    const cache = createMemoryTtlCache();
    expect(() => cache.set('x', 1, -5)).toThrow(RangeError);
  });
});
