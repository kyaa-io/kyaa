import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildSitemap } from "@/seo/sitemap";
import { createIndexNowHandler, runIndexNow, validatePublicationSnapshot } from "./indexnow";

const first = "https://kyaa.io/elina?locale=ko";
const second = "https://kyaa.io/c/elina/raffles/fff318a6-24c7-4012-8290-3494a55e287c?locale=en";
const hash = "a".repeat(64);
function dependencies(previous: Record<string,string> = {}, current: Record<string,string> = { [first]: hash }) {
  return {
    store: { claim: vi.fn().mockResolvedValue(previous), acknowledge: vi.fn().mockResolvedValue(true), release: vi.fn().mockResolvedValue(undefined) },
    loadSnapshot: vi.fn().mockResolvedValue(current),
    transport: vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
  };
}

describe("IndexNow publication boundary", () => {
  it.each(["/pages/groups", "/celebrities"] as const)("accepts sitemap URLs for %s", async (directory) => {
    const pages = buildSitemap([{ path: "/notices/fan-update", locale: "ko" }], directory);
    expect(pages.some(({ url }) => url.includes("/notices/fan-update?"))).toBe(true);
    const deps = dependencies({}, Object.fromEntries(pages.map(({ url }) => [url, hash])));
    expect((await runIndexNow(deps)).status).toBe("submitted");
  });
  it("sends changed and removed public URLs then acknowledges the entire snapshot", async () => {
    const deps = dependencies({ [first]: "b".repeat(64), [second]: hash });
    expect(await runIndexNow(deps)).toEqual({ status: "submitted", submitted: 2 });
    const [url, request] = deps.transport.mock.calls[0];
    expect(url).toBe("https://api.indexnow.org/indexnow");
    expect(request.redirect).toBe("manual");
    expect(request.headers).toEqual({ "content-type": "application/json" });
    const body = JSON.parse(request.body);
    expect(body.host).toBe("kyaa.io");
    expect(body.urlList).toEqual([second, first].sort());
    expect(body.keyLocation).toBe(`https://kyaa.io/${body.key}.txt`);
    expect(deps.store.acknowledge).toHaveBeenCalledWith(expect.any(String), { [first]: hash });
    expect(deps.store.release).toHaveBeenCalledOnce();
  });
  it("does not notify unchanged snapshots or acquire concurrently held work", async () => {
    const deps = dependencies({ [first]: hash });
    expect(await runIndexNow(deps)).toEqual({ status: "unchanged", submitted: 0 });
    expect(deps.transport).not.toHaveBeenCalled();
    deps.store.claim.mockResolvedValueOnce(null);
    expect(await runIndexNow(deps)).toEqual({ status: "busy", submitted: 0 });
    expect(deps.loadSnapshot).toHaveBeenCalledOnce();
  });
  it.each([202, 200])("accepts only protocol success %s", async (status) => {
    const deps = dependencies(); deps.transport.mockResolvedValue(new Response(null, { status }));
    await runIndexNow(deps);
    expect(deps.store.acknowledge).toHaveBeenCalledOnce();
  });
  it.each([201, 302, 403, 422])("retains retry state on response %s", async (status) => {
    const deps = dependencies(); deps.transport.mockResolvedValue(new Response(null, { status }));
    await expect(runIndexNow(deps)).rejects.toThrow("INDEXNOW_REJECTED");
    expect(deps.store.acknowledge).not.toHaveBeenCalled();
    expect(deps.store.release).toHaveBeenCalledOnce();
  });
  it("does not turn query failure or an empty projection into mass URL removal", async () => {
    const deps = dependencies({ [first]: hash });
    deps.loadSnapshot.mockRejectedValueOnce(new Error("query failed"));
    await expect(runIndexNow(deps)).rejects.toThrow("query failed");
    deps.loadSnapshot.mockResolvedValueOnce({});
    await expect(runIndexNow(deps)).rejects.toThrow("INVALID_PUBLICATION_SNAPSHOT");
    expect(deps.transport).not.toHaveBeenCalled();
    expect(deps.store.acknowledge).not.toHaveBeenCalled();
  });
  it("fences expired workers and preserves retry state on network failure", async () => {
    const deps = dependencies(); deps.store.acknowledge.mockResolvedValueOnce(false);
    await expect(runIndexNow(deps)).rejects.toThrow("INDEXNOW_LEASE_EXPIRED");
    deps.transport.mockRejectedValueOnce(new TypeError("network failed"));
    expect(await runIndexNow(deps)).toEqual({ status: "deferred", submitted: 0 });
    expect(deps.store.release).toHaveBeenCalledTimes(2);
  });
  it("bounds batches and retains the whole prior snapshot if a later batch fails", async () => {
    const current = Object.fromEntries(Array.from({ length: 10_001 }, (_, i) => [`https://kyaa.io/creator-${i}?locale=ko`, hash]));
    const deps = dependencies({}, current);
    deps.transport.mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect(await runIndexNow(deps)).toEqual({ status: "deferred", submitted: 0 });
    expect(deps.transport.mock.calls.map(([, request]) => JSON.parse(request.body).urlList.length)).toEqual([10_000, 1]);
    expect(deps.store.acknowledge).not.toHaveBeenCalled();
    expect(deps.store.release).toHaveBeenCalledOnce();
  });
  it.each([
    "https://evil.example/elina?locale=ko", "https://kyaa.io/admin?locale=ko",
    "https://kyaa.io/c/elina/tickets?locale=en", "https://kyaa.io/elina?locale=ko&email=private",
    "https://kyaa.io/test-creator?locale=ko", "https://kyaa.io/elina?locale=xx",
    "https://kyaa.io/elina?locale=ko#private", "https://name:pass@kyaa.io/elina?locale=ko",
    "https://kyaa.io/c/elina/raffles/not-an-id?locale=ko", "https://kyaa.io/elina?locale=ko&locale=en",
  ])("rejects unsafe current or persisted URL %s", (url) => {
    expect(() => validatePublicationSnapshot({ [url]: hash })).toThrow("INVALID_PUBLICATION_SNAPSHOT");
  });
  it("rejects invalid digests and allows all supported static language URLs", () => {
    expect(() => validatePublicationSnapshot({ [first]: "raw private text" })).toThrow();
    expect(validatePublicationSnapshot({ "https://kyaa.io/guide?locale=zh-Hant": hash })).toEqual({ "https://kyaa.io/guide?locale=zh-Hant": hash });
  });
});

describe("IndexNow stale persisted snapshot", () => {
  const stale = "https://kyaa.io/c/elina/tickets?locale=en";
  const staleLocale = "https://kyaa.io/elina?locale=xx";
  const private_ = "https://kyaa.io/admin?locale=ko";
  const submittedUrls = (deps: ReturnType<typeof dependencies>) =>
    deps.transport.mock.calls.flatMap(([, request]) => JSON.parse(request.body).urlList as string[]);

  it("drops rejected prior entries, still submits and saves the current snapshot, then reports unchanged", async () => {
    const deps = dependencies({ [first]: hash, [stale]: hash, [staleLocale]: hash, [private_]: hash }, { [first]: hash, [second]: hash });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runIndexNow(deps)).toEqual({ status: "submitted", submitted: 1 });
      expect(submittedUrls(deps)).toEqual([second]);
      expect(deps.store.acknowledge).toHaveBeenCalledWith(expect.any(String), { [first]: hash, [second]: hash });
      expect(warning).toHaveBeenCalledOnce();
      expect(warning).toHaveBeenCalledWith({ event: "indexnow_failure", stage: "validate_previous", code: "INVALID_PUBLICATION_SNAPSHOT", retry: false, dropped: 3 });
      deps.store.claim.mockResolvedValueOnce({ [first]: hash, [second]: hash });
      expect(await runIndexNow(deps)).toEqual({ status: "unchanged", submitted: 0 });
    } finally {
      warning.mockRestore();
    }
  });
  it.each([["a string", "broken"], ["an array", [first]]])("treats %s as an empty prior snapshot", async (_name, previous) => {
    const deps = dependencies({}, { [first]: hash });
    deps.store.claim.mockResolvedValue(previous);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runIndexNow(deps)).toEqual({ status: "submitted", submitted: 1 });
      expect(deps.store.acknowledge).toHaveBeenCalledWith(expect.any(String), { [first]: hash });
    } finally {
      warning.mockRestore();
    }
  });
  it("drops entries with a bad digest and never writes dropped addresses to logs or the submission", async () => {
    const deps = dependencies({ [first]: "raw private text", [private_]: hash }, { [first]: hash });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runIndexNow(deps)).toEqual({ status: "submitted", submitted: 1 });
      expect(submittedUrls(deps)).toEqual([first]);
      expect(JSON.stringify(warning.mock.calls)).not.toMatch(/admin|kyaa\.io|raw private/);
    } finally {
      warning.mockRestore();
    }
  });
  it("does not log when every prior entry is valid", async () => {
    const deps = dependencies({ [first]: hash }, { [first]: hash });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await runIndexNow(deps);
      expect(warning).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });
  it("keeps the current snapshot strict: an invalid current address still stops before any submission", async () => {
    const deps = dependencies({ [first]: hash }, { [first]: hash, [private_]: hash });
    await expect(runIndexNow(deps)).rejects.toThrow("INVALID_PUBLICATION_SNAPSHOT");
    expect(deps.transport).not.toHaveBeenCalled();
    expect(deps.store.acknowledge).not.toHaveBeenCalled();
  });
});

describe("IndexNow cron authorization", () => {
  const secret = "x".repeat(32);
  it("checks authorization and production before executing any DB/external work", async () => {
    const execute = vi.fn();
    const handler = createIndexNowHandler({ secret, production: true, execute });
    expect((await handler(new Request("https://kyaa.io/api/internal/seo/indexnow"))).status).toBe(401);
    const request = new Request("https://kyaa.io/api/internal/seo/indexnow", { headers: { authorization: `Bearer ${secret}` } });
    const preview = createIndexNowHandler({ secret, production: false, execute });
    expect((await preview(request)).status).toBe(409);
    expect(execute).not.toHaveBeenCalled();
  });
  it("returns 200 for unchanged work and 202 for upstream backpressure", async () => {
    const request = new Request("https://kyaa.io/api/internal/seo/indexnow", { headers: { authorization: `Bearer ${secret}` } });
    const deps = dependencies({ [first]: hash });
    const handler = createIndexNowHandler({ secret, production: true, execute: () => runIndexNow(deps) });
    expect((await handler(request)).status).toBe(200);
    deps.store.claim.mockResolvedValue({});
    deps.transport.mockResolvedValue(new Response(null, { status: 503 }));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect((await handler(request)).status).toBe(202);
      expect(warning).toHaveBeenCalledWith({ event: "indexnow_failure", stage: "submit", code: "INDEXNOW_REJECTED", retry: true, upstreamStatus: 503 });
      expect(deps.store.acknowledge).toHaveBeenCalledOnce();
    } finally {
      warning.mockRestore();
    }
  });
  it("returns only no-store counts or sanitized failure codes", async () => {
    const request = new Request("https://kyaa.io/api/internal/seo/indexnow", { headers: { authorization: `Bearer ${secret}` } });
    const execute = vi.fn().mockRejectedValueOnce(new Error("private value")).mockResolvedValueOnce({ status: "submitted", submitted: 3 });
    const handler = createIndexNowHandler({ secret, production: true, execute });
    const failure = await handler(request);
    expect(failure.status).toBe(503);
    expect(await failure.text()).not.toContain("private value");
    const success = await handler(request);
    expect(success.headers.get("cache-control")).toBe("no-store");
    expect(await success.json()).toEqual({ status: "submitted", submitted: 3 });
  });
});
