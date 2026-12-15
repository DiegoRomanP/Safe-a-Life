export interface CacheStats {
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly size: number;
  readonly hitRate: number;
}

export interface CacheStore {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlMs?: number): void;
  delete(key: string): boolean;
  deleteByPrefix(prefix: string): number;
  clear(): void;
  stats(): CacheStats;
}

export interface MemoryTtlCacheOptions {
  readonly maxEntries?: number;
  readonly defaultTtlMs?: number;
  readonly now?: () => number;
}

interface CacheEntry {
  readonly value: unknown;
  readonly expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 256;
const DEFAULT_TTL_MS = 30_000;

export function createMemoryTtlCache(options: MemoryTtlCacheOptions = {}): CacheStore {
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const defaultTtlMs = options.defaultTtlMs ?? DEFAULT_TTL_MS;
  const now = options.now ?? Date.now;

  if (!Number.isInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError('maxEntries must be a positive integer');
  }
  if (!Number.isFinite(defaultTtlMs) || defaultTtlMs <= 0) {
    throw new RangeError('defaultTtlMs must be a positive number');
  }

  const entries = new Map<string, CacheEntry>();
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  const pruneExpired = (timestamp: number): void => {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= timestamp) {
        entries.delete(key);
      }
    }
  };

  return Object.freeze({
    get<T>(key: string): T | undefined {
      const entry = entries.get(key);
      if (!entry) {
        misses += 1;
        return undefined;
      }
      if (entry.expiresAt <= now()) {
        entries.delete(key);
        misses += 1;
        return undefined;
      }
      entries.delete(key);
      entries.set(key, entry);
      hits += 1;
      return entry.value as T;
    },

    set<T>(key: string, value: T, ttlMs: number = defaultTtlMs): void {
      if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
        throw new RangeError('ttlMs must be a positive number');
      }
      const timestamp = now();
      if (entries.has(key)) {
        entries.delete(key);
      } else if (entries.size >= maxEntries) {
        pruneExpired(timestamp);
        while (entries.size >= maxEntries) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
          evictions += 1;
        }
      }
      entries.set(key, { value, expiresAt: timestamp + ttlMs });
    },

    delete(key: string): boolean {
      return entries.delete(key);
    },

    deleteByPrefix(prefix: string): number {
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
    },

    stats(): CacheStats {
      pruneExpired(now());
      const total = hits + misses;
      return Object.freeze({
        hits,
        misses,
        evictions,
        size: entries.size,
        hitRate: total === 0 ? 0 : Number((hits / total).toFixed(4)),
      });
    },
  });
}
