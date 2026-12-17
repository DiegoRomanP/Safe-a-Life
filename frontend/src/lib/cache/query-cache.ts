export interface QueryCacheStats {
  readonly hits: number;
  readonly misses: number;
  readonly size: number;
}

export interface QueryCache {
  getOrLoad<T>(key: string, loader: () => Promise<T>, ttlMs?: number): Promise<T>;
  invalidatePrefix(prefix: string): number;
  clear(): void;
  stats(): QueryCacheStats;
}

interface CacheEntry {
  readonly value: unknown;
  readonly expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 128;
const DEFAULT_TTL_MS = 20_000;

export function createQueryCache(
  maxEntries: number = DEFAULT_MAX_ENTRIES,
  defaultTtlMs: number = DEFAULT_TTL_MS,
  now: () => number = Date.now,
): QueryCache {
  const entries = new Map<string, CacheEntry>();
  const inflight = new Map<string, Promise<unknown>>();
  let hits = 0;
  let misses = 0;

  return {
    async getOrLoad<T>(key: string, loader: () => Promise<T>, ttlMs: number = defaultTtlMs): Promise<T> {
      const existing = entries.get(key);
      if (existing && existing.expiresAt > now()) {
        entries.delete(key);
        entries.set(key, existing);
        hits += 1;
        return existing.value as T;
      }
      if (existing) {
        entries.delete(key);
      }

      const pending = inflight.get(key);
      if (pending) {
        hits += 1;
        return pending as Promise<T>;
      }

      misses += 1;
      const promise = loader()
        .then((value) => {
          if (entries.size >= maxEntries) {
            const oldest = entries.keys().next().value;
            if (oldest !== undefined) entries.delete(oldest);
          }
          entries.set(key, { value, expiresAt: now() + ttlMs });
          return value;
        })
        .finally(() => {
          inflight.delete(key);
        });

      inflight.set(key, promise);
      return promise;
    },

    invalidatePrefix(prefix: string): number {
      let removed = 0;
      for (const key of entries.keys()) {
        if (key.startsWith(prefix)) {
          entries.delete(key);
          removed += 1;
        }
      }
      return removed;
    },

    clear(): void {
      entries.clear();
      inflight.clear();
    },

    stats(): QueryCacheStats {
      return { hits, misses, size: entries.size };
    },
  };
}

export const queryCache = createQueryCache();
