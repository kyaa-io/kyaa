/**
 * A short in-process cache for public reads that every visitor sees the same. Each ECS task keeps its own copy, so a read can be
 * up to `ttlMs` old on top of any publication delay. Callers that arrive while the same key is being read share that one read
 * (single-flight), so however many visitors arrive, one task sends at most one read per key at a time.
 *
 * When the database is in trouble (12/02 06:10, every home render waited 10 s for a saturated database):
 * - `staleMs`: a read that fails hands back the last good value while it is younger than this, instead of the error.
 * - `slowMs`: a read that has not answered by then hands back that last good value too; the read keeps running and refills the cache.
 * - `failureCooldownMs`: after a failed read the key is not read again for this long. Callers get the last good value, or the same
 *   error at once, rather than each starting a read of their own against a database that is already failing.
 */
export interface ShortSharedCache<T> {
  read(key: string, load: () => Promise<T>): Promise<T>;
  clear(): void;
}

type Entry<T> = { value: T; storedAt: number };
type Failure = { error: unknown; until: number };

export function createShortSharedCache<T>(options: {
  ttlMs: number;
  staleMs?: number;
  slowMs?: number;
  failureCooldownMs?: number;
  maxEntries?: number;
  now?: () => number;
}): ShortSharedCache<T> {
  const now = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? 16;
  const staleMs = Math.max(options.staleMs ?? 0, options.ttlMs);
  const cooldownMs = options.failureCooldownMs ?? 0;
  const done = new Map<string, Entry<T>>();
  const inflight = new Map<string, Promise<T>>();
  const failed = new Map<string, Failure>();

  const usable = (key: string) => {
    const hit = done.get(key);
    return hit && now() - hit.storedAt < staleMs ? hit : undefined;
  };

  const start = (key: string, load: () => Promise<T>) => {
    const running = inflight.get(key);
    if (running) return running;
    const started = Promise.resolve().then(load).then(value => {
      done.delete(key);
      done.set(key, { value, storedAt: now() });
      failed.delete(key);
      while (done.size > maxEntries) done.delete(done.keys().next().value as string);
      return value;
    }, (error: unknown) => {
      if (cooldownMs > 0) failed.set(key, { error, until: now() + cooldownMs });
      throw error;
    }).finally(() => { inflight.delete(key); });
    inflight.set(key, started);
    return started;
  };

  return {
    read(key, load) {
      const hit = done.get(key);
      if (hit && now() - hit.storedAt < options.ttlMs) return Promise.resolve(hit.value);
      const failure = failed.get(key);
      if (failure && failure.until > now()) {
        const stale = usable(key);
        return stale ? Promise.resolve(stale.value) : Promise.reject(failure.error);
      }
      const reading = start(key, load);
      const stale = usable(key);
      if (!stale) return reading;
      const fallback = reading.catch(() => stale.value);
      if (!options.slowMs) return fallback;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const slow = new Promise<T>(resolve => { timer = setTimeout(() => resolve(stale.value), options.slowMs); });
      return Promise.race([fallback, slow]).finally(() => clearTimeout(timer));
    },
    clear() { done.clear(); inflight.clear(); failed.clear(); },
  };
}
