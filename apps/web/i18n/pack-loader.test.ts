import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const attempts = vi.hoisted(() => ({ ja: 0 }));
vi.mock("./packs/ja", () => {
  attempts.ja += 1;
  throw new Error("chunk could not be fetched");
});

describe("language pack that cannot be fetched", () => {
  beforeEach(() => { (process as { browser?: boolean }).browser = true; vi.useFakeTimers(); });
  afterEach(() => { (process as { browser?: boolean }).browser = false; vi.useRealTimers(); });

  it("tries twice, then stops waiting for the pack and never asks again", async () => {
    const { loadLocalePack } = await import("./pack-loader");
    const { isPackReady } = await import("./pack-registry");
    expect(isPackReady("ja")).toBe(false);
    const loading = loadLocalePack("ja");
    await vi.advanceTimersByTimeAsync(2000);
    await loading;
    expect(attempts.ja).toBe(2);
    expect(isPackReady("ja")).toBe(true);
    await loadLocalePack("ja");
    expect(attempts.ja).toBe(2);
  });
});
