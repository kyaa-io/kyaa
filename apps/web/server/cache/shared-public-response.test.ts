import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createSharedPublicResponses, publicResponseKey } from "./shared-public-response";

const options = { ttlMs: 30_000, staleOnErrorMs: 600_000, readTimeoutMs: 5_000, failureCooldownMs: 5_000 };

describe("shared public responses", () => {
  it("builds one answer for many callers and gives each its own readable copy with the same headers", async () => {
    const answers = createSharedPublicResponses(options);
    const produce = vi.fn(async () => Response.json({ rows: [1] }, { headers: { "cache-control": "private, max-age=60" } }));
    const responses = await Promise.all(Array.from({ length: 20 }, () => answers.read("k", produce)));
    expect(produce).toHaveBeenCalledTimes(1);
    for (const response of responses) {
      expect(response.headers.get("cache-control")).toBe("private, max-age=60");
      expect(await response.json()).toEqual({ rows: [1] });
    }
  });

  it("hands a failed answer to the callers that waited on it and does not keep it", async () => {
    const answers = createSharedPublicResponses({ ...options, failureCooldownMs: 0 });
    const failing = vi.fn(async () => Response.json({ error: "RANKING_UNAVAILABLE" }, { status: 503 }));
    const [a, b] = await Promise.all([answers.read("k", failing), answers.read("k", failing)]);
    expect([a!.status, b!.status]).toEqual([503, 503]);
    expect(await b!.json()).toEqual({ error: "RANKING_UNAVAILABLE" });
    expect(failing).toHaveBeenCalledTimes(1);
    expect((await answers.read("k", async () => Response.json({ ok: true }))).status).toBe(200);
  });

  it("keeps answering with the last good answer while the source fails", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const answers = createSharedPublicResponses(options);
      await answers.read("k", async () => Response.json({ rows: ["old"] }));
      vi.setSystemTime(60_000);
      const response = await answers.read("k", async () => Response.json({ error: "x" }, { status: 503 }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ rows: ["old"] });
    } finally { vi.useRealTimers(); }
  });

  it("keys an address by path and sorted query", () => {
    expect(publicResponseKey(new Request("https://kyaa.io/api/rankings/home?locale=ko&kind=fans")))
      .toBe(publicResponseKey(new Request("https://kyaa.io/api/rankings/home?kind=fans&locale=ko")));
    expect(publicResponseKey(new Request("https://kyaa.io/api/rankings/home?kind=fans")))
      .not.toBe(publicResponseKey(new Request("https://kyaa.io/api/rankings/home?kind=creators")));
  });
});

describe("shared public responses with a source that does not answer", () => {
  it("answers 503 after the read timeout when there is no older answer", async () => {
    vi.useFakeTimers();
    try {
      const answers = createSharedPublicResponses(options);
      const pending = answers.read("k", () => new Promise<Response>(() => {}));
      await vi.advanceTimersByTimeAsync(5_000);
      const response = await pending;
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
    } finally { vi.useRealTimers(); }
  });
});
