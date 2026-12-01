import { describe, expect, it, vi } from "vitest";
import { createShortSharedCache, ShortSharedCacheTimeoutError } from "./short-shared-cache";

const gate = () => { let open!: (value: string) => void; const promise = new Promise<string>(resolve => { open = resolve; }); return { promise, open }; };

describe("short shared cache", () => {
  it("lets concurrent readers of one key share a single load", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1000 });
    const pending = gate();
    const load = vi.fn(() => pending.promise);
    const readers = Promise.all(Array.from({ length: 50 }, () => cache.read("ko:3", load)));
    pending.open("page");
    expect(await readers).toEqual(Array(50).fill("page"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("serves a fresh value without loading, then loads again once it is older than the ttl", async () => {
    let time = 0;
    const cache = createShortSharedCache<number>({ ttlMs: 1000, now: () => time });
    const load = vi.fn(async () => time);
    expect(await cache.read("k", load)).toBe(0);
    time = 999;
    expect(await cache.read("k", load)).toBe(0);
    time = 1000;
    expect(await cache.read("k", load)).toBe(1000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps keys apart", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1000 });
    expect(await cache.read("ko", async () => "가")).toBe("가");
    expect(await cache.read("en", async () => "a")).toBe("a");
    expect(await cache.read("ko", async () => "x")).toBe("가");
  });

  it("does not keep a failed load: every waiter gets the error and the next call loads again", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1000 });
    const pending = gate();
    const failing = vi.fn(() => pending.promise.then(() => { throw new Error("db down"); }));
    const waiters = [cache.read("k", failing), cache.read("k", failing)].map(read => expect(read).rejects.toThrow("db down"));
    pending.open("");
    await Promise.all(waiters);
    expect(failing).toHaveBeenCalledTimes(1);
    expect(await cache.read("k", async () => "ok")).toBe("ok");
  });

  it("turns a synchronous throw in the loader into a rejection and forgets it", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1000 });
    await expect(cache.read("k", () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(await cache.read("k", async () => "ok")).toBe("ok");
  });

  it("drops the oldest key past the size limit", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1000, maxEntries: 2 });
    for (const key of ["a", "b", "c"]) await cache.read(key, async () => key);
    const load = vi.fn(async () => "again");
    await cache.read("a", load);
    expect(load).toHaveBeenCalledTimes(1);
    await cache.read("c", load);
    expect(load).toHaveBeenCalledTimes(1);
  });

  describe("old value on failure", () => {
    it("serves the last good value for up to staleOnErrorMs when the read fails, then gives the error", async () => {
      let time = 0;
      const onStale = vi.fn();
      const cache = createShortSharedCache<string>({ ttlMs: 1000, staleOnErrorMs: 600_000, onStale, now: () => time });
      expect(await cache.read("k", async () => "good")).toBe("good");
      const failing = vi.fn(async () => { throw new Error("db down"); });
      time = 5000;
      expect(await cache.read("k", failing)).toBe("good");
      expect(onStale).toHaveBeenCalledWith("k", "error", 5000);
      time = 599_999;
      expect(await cache.read("k", failing)).toBe("good");
      time = 600_000 + 1;
      await expect(cache.read("k", failing)).rejects.toThrow("db down");
    });

    it("never serves an old value when staleOnErrorMs is not set", async () => {
      let time = 0;
      const cache = createShortSharedCache<string>({ ttlMs: 1000, now: () => time });
      await cache.read("k", async () => "good");
      time = 2000;
      await expect(cache.read("k", async () => { throw new Error("db down"); })).rejects.toThrow("db down");
    });

    it("replaces the old value as soon as a read succeeds again", async () => {
      let time = 0;
      const cache = createShortSharedCache<string>({ ttlMs: 1000, staleOnErrorMs: 600_000, now: () => time });
      await cache.read("k", async () => "one");
      time = 2000;
      expect(await cache.read("k", async () => "two")).toBe("two");
      time = 2500;
      expect(await cache.read("k", async () => { throw new Error("x"); })).toBe("two");
    });
  });

  describe("read time limit", () => {
    it("stops waiting after readTimeoutMs and serves the old value; the read finishes in the background and fills the cache", async () => {
      vi.useFakeTimers();
      try {
        let time = 0;
        const onStale = vi.fn();
        const cache = createShortSharedCache<string>({ ttlMs: 1000, staleOnErrorMs: 600_000, readTimeoutMs: 5000, onStale, now: () => time });
        await cache.read("k", async () => "old");
        time = 2000;
        const slow = gate();
        const load = vi.fn(() => slow.promise);
        const waiting = cache.read("k", load);
        await vi.advanceTimersByTimeAsync(5000);
        expect(await waiting).toBe("old");
        expect(onStale).toHaveBeenCalledWith("k", "timeout", 2000);
        // A second caller joins the read that is still running instead of asking the database again.
        const second = cache.read("k", load);
        slow.open("new");
        expect(await second).toBe("new");
        expect(load).toHaveBeenCalledTimes(1);
        expect(await cache.read("k", load)).toBe("new");
      } finally { vi.useRealTimers(); }
    });

    it("rejects with a timeout error when there is no old value, and a late failure is not an unhandled rejection", async () => {
      vi.useFakeTimers();
      try {
        const cache = createShortSharedCache<string>({ ttlMs: 1000, readTimeoutMs: 5000 });
        const slow = gate();
        const waiting = cache.read("k", () => slow.promise.then(() => { throw new Error("late"); }));
        const rejected = expect(waiting).rejects.toBeInstanceOf(ShortSharedCacheTimeoutError);
        await vi.advanceTimersByTimeAsync(5000);
        await rejected;
        slow.open("");
        await vi.advanceTimersByTimeAsync(0);
        expect(await cache.read("k", async () => "ok")).toBe("ok");
      } finally { vi.useRealTimers(); }
    });

    it("does not time out a read that finishes in time", async () => {
      const cache = createShortSharedCache<string>({ ttlMs: 1000, readTimeoutMs: 5000 });
      expect(await cache.read("k", async () => "fast")).toBe("fast");
    });
  });
});

describe("short shared cache failure cooldown (INCIDENT-HOME-OUTAGE-1202)", () => {
  it("does not ask a failing source again during the cooldown, then asks once it is over", async () => {
    let time = 0;
    const cache = createShortSharedCache<string>({ ttlMs: 1_000, staleOnErrorMs: 60_000, failureCooldownMs: 5_000, now: () => time });
    await cache.read("k", async () => "old");
    time = 2_000;
    const failing = vi.fn(async (): Promise<string> => { throw new Error("db down"); });
    expect(await cache.read("k", failing)).toBe("old");
    for (const at of [2_500, 4_000, 6_999]) { time = at; expect(await cache.read("k", failing)).toBe("old"); }
    expect(failing).toHaveBeenCalledTimes(1);
    time = 7_000;
    expect(await cache.read("k", async () => "new")).toBe("new");
  });

  it("answers with the same error at once during the cooldown when there is no older value", async () => {
    let time = 0;
    const cache = createShortSharedCache<string>({ ttlMs: 1_000, failureCooldownMs: 5_000, now: () => time });
    const failing = vi.fn(async (): Promise<string> => { throw new Error("db down"); });
    await expect(cache.read("k", failing)).rejects.toThrow("db down");
    time = 4_000;
    await expect(cache.read("k", failing)).rejects.toThrow("db down");
    expect(failing).toHaveBeenCalledTimes(1);
    time = 5_000;
    expect(await cache.read("k", async () => "ok")).toBe("ok");
  });
});

describe("short shared cache read reporting", () => {
  it("reports each real read of the source with its outcome, and nothing for answers from the cache", async () => {
    let time = 0;
    const onLoad = vi.fn();
    const cache = createShortSharedCache<string>({ ttlMs: 1_000, onLoad, now: () => time });
    await Promise.all([cache.read("k", async () => { time += 40; return "a"; }), cache.read("k", async () => "unused")]);
    await cache.read("k", async () => "unused");
    time = 5_000;
    await expect(cache.read("k", async () => { throw new Error("db down"); })).rejects.toThrow("db down");
    expect(onLoad.mock.calls).toEqual([["k", 40, "success"], ["k", 0, "error"]]);
  });
});
