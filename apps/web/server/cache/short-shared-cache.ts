/**
 * A short in-process cache for public reads that every visitor sees the same. Each ECS task keeps its own copy, so a read can be
 * up to `ttlMs` old on top of any publication delay.
 *
 * - Single-flight: callers that arrive while a key is being read share that one read.
 * - `readTimeoutMs`: a caller stops waiting after this long. The read itself keeps running and fills the cache when it ends, and
 *   later callers join it, so a slow database is never asked the same thing twice.
 * - `staleOnErrorMs`: when the read fails or times out, the last good value is served if it is at most this old (counted from when
 *   it was read, not from `ttlMs`). Without such a value the caller gets the error. A failed read is never stored.
 * - `failureCooldownMs`: after a read fails or times out, the key is not read again for this long. Callers get the last good value
 *   (within `staleOnErrorMs`) or the same error at once, instead of each starting a read against a database that is already failing.
 *
 * Shared names for the other public reads (INCIDENT-HOME-OUTAGE-1202): `createShortSharedCache`, `PUBLIC_READ_STALE_MS`,
 * `PUBLIC_READ_TIMEOUT_MS`, `ShortSharedCacheTimeoutError`.
 */
export const PUBLIC_READ_STALE_MS = 10 * 60_000;
export const PUBLIC_READ_TIMEOUT_MS = 5_000;

export class ShortSharedCacheTimeoutError extends Error {
  constructor(readonly key: string, readonly timeoutMs: number) { super(`Shared read "${key}" did not finish within ${timeoutMs} ms`); }
}

export interface ShortSharedCacheOptions {
  ttlMs: number;
  /** Keys kept at once; the oldest read is dropped first. Default 16. */
  maxEntries?: number;
  /** Serve the last good value for this long after a failed or timed-out read. Default 0 (never). */
  staleOnErrorMs?: number;
  /** Longest a caller waits for a read. Default none. */
  readTimeoutMs?: number;
  /** After a failed or timed-out read, how long the key waits before the database is asked again. Default 0 (ask at once). */
  failureCooldownMs?: number;
  /** Called when a read of the source ends (not for answers from the cache), e.g. to count real database reads under load. */
  onLoad?: (key: string, durationMs: number, outcome: "success" | "error") => void;
  /** Called each time an old value is served in place of a failed read, e.g. to log it. */
  onStale?: (key: string, reason: "error" | "timeout", ageMs: number) => void;
  now?: () => number;
}

export interface ShortSharedCache<T> {
  read(key: string, load: () => Promise<T>): Promise<T>;
  clear(): void;
}

export function createShortSharedCache<T>(options: ShortSharedCacheOptions): ShortSharedCache<T> {
  const now = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? 16;
  const staleOnErrorMs = options.staleOnErrorMs ?? 0;
  const done = new Map<string, { value: T; readAt: number }>();
  const inflight = new Map<string, Promise<T>>();
  const failedUntil = new Map<string, { error: unknown; until: number }>();

  const startRead = (key: string, load: () => Promise<T>) => {
    const began = now();
    const loaded = (outcome: "success" | "error") => { try { options.onLoad?.(key, now() - began, outcome); } catch { /* a broken logger must not change the read */ } };
    const started = Promise.resolve().then(load).then(value => {
      loaded("success");
      done.delete(key);
      done.set(key, { value, readAt: now() });
      failedUntil.delete(key);
      while (done.size > maxEntries) done.delete(done.keys().next().value as string);
      return value;
    }, (error: unknown) => { loaded("error"); throw error; }).finally(() => { inflight.delete(key); });
    // A caller that timed out has stopped listening; the read must not turn into an unhandled rejection.
    started.catch(() => undefined);
    inflight.set(key, started);
    return started;
  };

  const waitFor = (key: string, read: Promise<T>): Promise<T> => {
    const limit = options.readTimeoutMs;
    if (limit === undefined) return read;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new ShortSharedCacheTimeoutError(key, limit)), limit);
      timer.unref?.();
      read.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
    });
  };

  return {
    async read(key, load) {
      const hit = done.get(key);
      if (hit && now() - hit.readAt < options.ttlMs) return hit.value;
      const last = failedUntil.get(key);
      const cooling = last && last.until > now() ? last : undefined;
      try {
        if (cooling) throw cooling.error;
        return await waitFor(key, inflight.get(key) ?? startRead(key, load));
      } catch (error) {
        if (options.failureCooldownMs && !cooling) failedUntil.set(key, { error, until: now() + options.failureCooldownMs });
        const old = done.get(key);
        const age = old ? now() - old.readAt : Infinity;
        if (!old || age > staleOnErrorMs) throw error;
        options.onStale?.(key, error instanceof ShortSharedCacheTimeoutError ? "timeout" : "error", age);
        return old.value;
      }
    },
    clear() { done.clear(); inflight.clear(); failedUntil.clear(); },
  };
}
