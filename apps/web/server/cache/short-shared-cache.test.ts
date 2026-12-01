import { describe, expect, it, vi } from "vitest";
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
