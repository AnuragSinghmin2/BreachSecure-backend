import { getRedisClient } from '../config/redis';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number;
}

const MAX_MEMORY_ENTRIES = 250;

/**
 * Dual-tier cache: uses Redis when connected and falls back to a bounded in-process
 * Map in development/single-instance mode. Disabled automatically under NODE_ENV=test
 * unless explicitly requested so mocked unit tests stay deterministic.
 */
export class AppCache {
  private memory = new Map<string, MemoryCacheEntry>();
  private readonly namespace: string;
  private readonly maxMemoryEntries: number;

  constructor(namespace: string, maxMemoryEntries = MAX_MEMORY_ENTRIES) {
    this.namespace = namespace;
    this.maxMemoryEntries = Math.max(1, maxMemoryEntries);
  }

  private fullKey(key: string): string {
    return `${this.namespace}:${key}`;
  }

  private isDisabled(): boolean {
    return process.env.NODE_ENV === 'test' && process.env.ENABLE_CACHE_IN_TEST !== 'true';
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.isDisabled()) return null;

    const fk = this.fullKey(key);
    const redis = getRedisClient();

    if (redis && redis.status === 'ready') {
      try {
        const raw = await redis.get(fk);
        if (raw) {
          return JSON.parse(raw) as T;
        }
      } catch {
        // Fall through to memory cache
      }
    }

    const mem = this.memory.get(fk);
    if (!mem) return null;
    if (mem.expiresAt <= Date.now()) {
      this.memory.delete(fk);
      return null;
    }

    try {
      return JSON.parse(mem.value) as T;
    } catch {
      this.memory.delete(fk);
      return null;
    }
  }

  async set<T>(key: string, data: T, ttlSeconds = 300): Promise<void> {
    if (this.isDisabled()) return;

    const fk = this.fullKey(key);
    const serialized = JSON.stringify(data);
    const redis = getRedisClient();

    if (redis && redis.status === 'ready') {
      try {
        await redis.set(fk, serialized, 'EX', Math.max(1, ttlSeconds));
      } catch {
        // Continue to memory fallback
      }
    }

    if (this.memory.size >= this.maxMemoryEntries) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey) {
        this.memory.delete(oldestKey);
      }
    }

    this.memory.set(fk, {
      value: serialized,
      expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
    });
  }

  async delByPrefix(prefix = ''): Promise<void> {
    const fullPrefix = `${this.namespace}:${prefix}`;

    for (const k of Array.from(this.memory.keys())) {
      if (k.startsWith(fullPrefix)) {
        this.memory.delete(k);
      }
    }

    if (this.isDisabled()) return;

    const redis = getRedisClient();
    if (redis && redis.status === 'ready') {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${fullPrefix}*`, 'COUNT', 100);
          cursor = nextCursor;
          if (keys.length > 0) {
            await redis.del(...keys);
          }
        } while (cursor !== '0');
      } catch {
        // Non-fatal cache invalidation failure
      }
    }
  }

  clearMemory(): void {
    this.memory.clear();
  }
}

export const breachCatalogCache = new AppCache('breach_catalog');
