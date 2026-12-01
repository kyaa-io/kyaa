import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createShortSharedCache } from "./short-shared-cache";

describe("short shared cache", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); });
  afterEach(() => { vi.useRealTimers(); });

  it("reuses an answer within the TTL and reads again after it", async () => {
    const cache = createShortSharedCache<number>({ ttlMs: 1_000 });
    const load = vi.fn(async () => load.mock.calls.length);
    expect(await cache.read("k", load)).toBe(1);
    vi.setSystemTime(999);
    expect(await cache.read("k", load)).toBe(1);
    vi.setSystemTime(1_000);
    expect(await cache.read("k", load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares one read among callers that arrive while it runs", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1_000 });
    let finish: (value: string) => void = () => {};
    const load = vi.fn(() => new Promise<string>(resolve => { finish = resolve; }));
    const reads = Array.from({ length: 50 }, () => cache.read("k", load));
    await Promise.resolve();
    finish("rows");
    expect(await Promise.all(reads)).toEqual(Array(50).fill("rows"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps different keys apart", async () => {
    const cache = createShortSharedCache<string>({ ttlMs: 1_000 });
    expect(await cache.read("ko", async () => "ko")).toBe("ko");
    expect(await cache.read("en", async () => "en")).toBe("en");
  });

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
