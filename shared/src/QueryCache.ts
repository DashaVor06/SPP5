import { LRUCache } from 'lru-cache';

interface Entry {
  value: unknown;
}

/**
 * LRU-кэш результатов «тяжёлых» запросов (списки, фасеты, агрегаты) с TTL.
 * Сбрасывается после пересборки данных и мутаций.
 */
export class QueryCache {
  private readonly cache: LRUCache<string, Entry>;

  constructor(options: { max?: number; ttlMs?: number } = {}) {
    this.cache = new LRUCache<string, Entry>({ max: options.max ?? 1000, ttl: options.ttlMs ?? 60_000 });
  }

  getOrCompute<T>(namespace: string, args: unknown, compute: () => T): T {
    const key = `${namespace}:${JSON.stringify(args ?? null)}`;
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached.value as T;
    const value = compute();
    this.cache.set(key, { value });
    return value;
  }

  clear(): void {
    this.cache.clear();
  }
}
