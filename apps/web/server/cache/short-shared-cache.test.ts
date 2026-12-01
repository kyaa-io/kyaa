import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createShortSharedCache } from "./short-shared-cache";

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
});

describe("short shared cache while the database fails or is slow", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); });
  afterEach(() => { vi.useRealTimers(); });

  it("answers a failed read with the last good value while it is not too old", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1_000, staleMs: 10_000 });
    await cache.read("k", async () => "old");
    vi.setSystemTime(2_000);
    expect(await cache.read("k", async () => { throw new Error("db down"); })).toBe("old");
    vi.setSystemTime(10_000);
    await expect(cache.read("k", async () => { throw new Error("db down"); })).rejects.toThrow("db down");
  });

  it("does not keep a failure as an answer when there is no older value", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1_000 });
    await expect(cache.read("k", async () => { throw new Error("db down"); })).rejects.toThrow("db down");
    expect(await cache.read("k", async () => "rows")).toBe("rows");
  });

  it("waits out the cooldown after a failure instead of asking the database again", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1_000, staleMs: 60_000, failureCooldownMs: 5_000 });
    await cache.read("k", async () => "old");
    vi.setSystemTime(2_000);
    const failing = vi.fn(async (): Promise<string> => { throw new Error("db down"); });
    expect(await cache.read("k", failing)).toBe("old");
    for (const at of [2_500, 4_000, 6_999]) {
      vi.setSystemTime(at);
      expect(await cache.read("k", failing)).toBe("old");
    }
    expect(failing).toHaveBeenCalledTimes(1);
    vi.setSystemTime(7_000);
    expect(await cache.read("k", async () => "new")).toBe("new");
  });

  it("rejects at once during the cooldown when there is nothing to fall back on", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1_000, failureCooldownMs: 5_000 });
    const failing = vi.fn(async (): Promise<string> => { throw new Error("db down"); });
    await expect(cache.read("k", failing)).rejects.toThrow("db down");
    vi.setSystemTime(4_000);
    await expect(cache.read("k", failing)).rejects.toThrow("db down");
    expect(failing).toHaveBeenCalledTimes(1);
  });

  it("answers a slow read with the last good value and lets the read refill the cache", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1_000, staleMs: 60_000, slowMs: 2_000 });
    await cache.read("k", async () => "old");
    vi.setSystemTime(5_000);
    let finish: (value: string) => void = () => {};
    const slow = cache.read("k", () => new Promise<string>(resolve => { finish = resolve; }));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await slow).toBe("old");
    finish("new");
    await vi.advanceTimersByTimeAsync(0);
    expect(await cache.read("k", async () => "unused")).toBe("new");
  });
});
