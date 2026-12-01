/**
 * A short in-process cache for public reads that every visitor sees the same. Each ECS task keeps its own copy, so a read can be
 * up to `ttlMs` old on top of any publication delay. Callers that arrive while the same key is being read share that one read
 * (single-flight). A failed read is never kept: the next call reads again, and every caller waiting on it gets the same error.
 */
export interface ShortSharedCache<T> {
  read(key: string, load: () => Promise<T>): Promise<T>;
  clear(): void;
}

export function createShortSharedCache<T>(options: { ttlMs: number; maxEntries?: number; now?: () => number }): ShortSharedCache<T> {
  const now = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? 16;
  const done = new Map<string, { value: T; expiresAt: number }>();
  const inflight = new Map<string, Promise<T>>();
  return {
    read(key, load) {
      const hit = done.get(key);
      if (hit && hit.expiresAt > now()) return Promise.resolve(hit.value);
      const running = inflight.get(key);
      if (running) return running;
      const started = Promise.resolve().then(load).then(value => {
        done.delete(key);
        done.set(key, { value, expiresAt: now() + options.ttlMs });
        while (done.size > maxEntries) done.delete(done.keys().next().value as string);
        return value;
      }).finally(() => { inflight.delete(key); });
      inflight.set(key, started);
      return started;
    },
    clear() { done.clear(); inflight.clear(); },
  };
}
