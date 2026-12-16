import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createDeploymentNoticeHandler } from "./deployment-notice";

const SHA = "a".repeat(40);
const TOKEN = "ghp_secretReadOnlyToken0123456789abcdef";
const BOT = "123456789:test-bot-token-0123456789abcdefghijklmnop";
const repository = { id: 1307387500, full_name: "kyaa-io/kyaa" };
const devText = "[DEV 반영] kyaa 수정사항이 반영됐어요\n\n• 버튼 간격을 디자인과 맞췄어요.\n\n확인하기\nhttps://dev.kyaa.io/nchive";
const prodText = "✅ kyaa 수정사항이 반영됐어요\n\n• 버튼 간격을 디자인과 맞췄어요.\n\n확인하기\nhttps://kyaa.io/nchive";
const devPayload = { provider: "aws", schemaVersion: 1, environment: "dev", sourceSha: SHA, imageDigest: `sha256:${"b".repeat(64)}`, sourceRunId: 123, workflowRunId: 123, workflowPath: ".github/workflows/aws-platform.yml", publicLive: false };
const prodPayload = { ...devPayload, environment: "prod", sourceRunId: 111, workflowRunId: 112, publicLive: true };
const receipt = { id: 200, head_sha: SHA, external_id: "100", app: { slug: "github-actions" }, status: "in_progress" };

type Failure = Response | Error | "not-json";
// Every lookup answers correctly unless `fail` names that lookup: a path fragment mapped to the failure to inject.
function setup({ site = "dev", fail = {} as Record<string, Failure | ((call: number) => Failure | undefined)>, githubToken = undefined as string | undefined, notFoundRetryDelayMs = 0 } = {}) {
  const calls: Record<string, number> = {};
  const dev = site === "dev";
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    void init;
    const path = String(url);
    if (path.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 321, chat: { id: -5187701508 } } });
    for (const [fragment, injected] of Object.entries(fail)) {
      // A leading "=" matches the end of the URL, to tell /deployments/100 from /deployments/100/statuses.
      if (!(fragment.startsWith("=") ? path.endsWith(fragment.slice(1)) : path.includes(fragment))) continue;
      calls[fragment] = (calls[fragment] ?? 0) + 1;
      const failure = typeof injected === "function" ? injected(calls[fragment]) : injected;
      if (failure === undefined) break;
      if (failure === "not-json") return new Response("<html>oops</html>", { status: 200 });
      if (failure instanceof Response) return failure;
      throw failure;
    }
    if (path === `https://api.github.com/repositories/${repository.id}`) return Response.json(repository);
    if (path.includes("/statuses?")) return Response.json([dev
      ? { state: "success", environment: "AWS dev", creator: { login: "github-actions[bot]" }, environment_url: "https://dev.kyaa.io", log_url: "https://github.com/kyaa-io/kyaa/actions/runs/123" }
      : { state: "success", environment: "AWS production", creator: { login: "github-actions[bot]" }, log_url: "https://github.com/kyaa-io/kyaa/actions/runs/112" }]);
    if (path.includes("/check-runs/")) return Response.json({ ...receipt, name: dev ? "Telegram deployment notice · DEV" : "Telegram deployment notice" });
    if (path.includes("/actions/runs/")) return Response.json(dev
      ? { id: 123, repository, head_sha: SHA, head_branch: "main", path: devPayload.workflowPath, event: "push", status: "completed", conclusion: "success" }
      : { id: 112, repository, head_sha: SHA, head_branch: "main", path: prodPayload.workflowPath, event: "push", status: "completed", conclusion: "success" });
    if (path.includes("/compare/")) return Response.json({ status: "identical" });
    if (path.includes("/api/health/live")) return Response.json({ status: "ok", revision: SHA });
    return Response.json({ id: 100, sha: SHA, environment: dev ? "AWS dev" : "AWS production", creator: { login: "github-actions[bot]" }, payload: dev ? devPayload : prodPayload });
  });
  const handler = createDeploymentNoticeHandler({ secret: "operator", botToken: BOT, githubToken, fetcher: fetcher as typeof fetch, notFoundRetryDelayMs });
  const call = async (images?: string[]) => {
    const response = await handler(new Request("https://dev.kyaa.io/api/internal/telegram/deployment-notices", {
      method: "POST", headers: { authorization: "Bearer operator", "content-type": "application/json" },
      body: JSON.stringify({ site: dev ? "dev" : "kyaa", deploymentId: 100, receiptId: 200, text: dev ? devText : prodText, ...(images ? { images } : {}) }),
    }));
    return { status: response.status, body: await response.json() as { error?: Record<string, unknown> } };
  };
  return { call, fetcher };
}
const github = (fetcher: ReturnType<typeof setup>["fetcher"]) => fetcher.mock.calls.filter(([url]) => String(url).startsWith("https://api.github.com/"));
const headerOf = (call: unknown[], name: string) => ((call[1] as RequestInit).headers as Record<string, string>)?.[name];

describe("GitHub read token", () => {
  it("sends Authorization on every GitHub lookup and nowhere else when a token is configured", async () => {
    const { call, fetcher } = setup({ githubToken: TOKEN });
    expect((await call()).status).toBe(200);
    const lookups = github(fetcher);
    expect(lookups.length).toBeGreaterThanOrEqual(5);
    for (const lookup of lookups) expect(headerOf(lookup, "authorization")).toBe(`Bearer ${TOKEN}`);
    const others = fetcher.mock.calls.filter(([url]) => !String(url).startsWith("https://api.github.com/"));
    expect(others.length).toBeGreaterThan(0);
    for (const other of others) expect(JSON.stringify((other[1] as RequestInit).headers ?? {})).not.toContain(TOKEN);
    expect(JSON.stringify(others.map(other => (other[1] as RequestInit).body))).not.toContain(TOKEN);
  });

  it("stays unauthenticated when no token is configured", async () => {
    const { call, fetcher } = setup();
    expect((await call()).status).toBe(200);
    for (const lookup of github(fetcher)) {
      expect(headerOf(lookup, "authorization")).toBeUndefined();
      expect(headerOf(lookup, "accept")).toBe("application/vnd.github+json");
    }
  });
});

describe("DEPLOYMENT_VERIFICATION_UNAVAILABLE names the failed lookup", () => {
  afterEach(() => vi.restoreAllMocks());
  const cases: Array<[string, Parameters<typeof setup>[0], Record<string, unknown>]> = [
    ["repository 404", { fail: { "/repositories/": new Response("{}", { status: 404 }) } }, { step: "repository", kind: "http", status: 404, rateLimited: false }],
    ["deployment 404", { fail: { "=/deployments/100": new Response("{}", { status: 404 }) } }, { step: "deployment", kind: "http", status: 404, rateLimited: false, retried: true }],
    ["statuses rate limit 403", { fail: { "/statuses?": new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }) } }, { step: "statuses", kind: "http", status: 403, rateLimited: true }],
    ["statuses 429 rate limit", { fail: { "/statuses?": new Response("{}", { status: 429, headers: { "x-ratelimit-remaining": "0" } }) } }, { step: "statuses", kind: "http", status: 429, rateLimited: true }],
    ["receipt 404", { fail: { "/check-runs/": new Response("{}", { status: 404 }) } }, { step: "receipt", kind: "http", status: 404, rateLimited: false, retried: true }],
    ["403 that is not a rate limit", { fail: { "/check-runs/": new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "42" } }) } }, { step: "receipt", kind: "http", status: 403, rateLimited: false }],
    ["receipt timeout", { fail: { "/check-runs/": new DOMException("signal timed out", "TimeoutError") } }, { step: "receipt", kind: "timeout", rateLimited: false }],
    ["receipt network error", { fail: { "/check-runs/": new TypeError("fetch failed") } }, { step: "receipt", kind: "network", rateLimited: false }],
    ["receipt broken JSON", { fail: { "/check-runs/": "not-json" } }, { step: "receipt", kind: "json", status: 200, rateLimited: false }],
    ["run 502", { fail: { "/actions/runs/": new Response("{}", { status: 502 }) } }, { step: "run", kind: "http", status: 502, rateLimited: false }],
    ["health timeout", { fail: { "/api/health/live": new DOMException("signal timed out", "TimeoutError") } }, { step: "health", kind: "timeout", rateLimited: false }],
    ["health broken JSON", { fail: { "/api/health/live": "not-json" } }, { step: "health", kind: "json", status: 200, rateLimited: false }],
    ["statuses 404 twice", { fail: { "/statuses?": new Response("{}", { status: 404 }) } }, { step: "statuses", kind: "http", status: 404, rateLimited: false, retried: true }],
    ["compare 404", { site: "kyaa", fail: { "/compare/": new Response("{}", { status: 404 }) } }, { step: "compare", kind: "http", status: 404, rateLimited: false }],
  ];
  for (const [label, config, expected] of cases) {
    it(`${label} → 503 with step/status in the response and one log line`, async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { call, fetcher } = setup({ ...config, githubToken: TOKEN });
      const result = await call();
      expect(result.status).toBe(503);
      expect(result.body).toEqual({ error: { code: "DEPLOYMENT_VERIFICATION_UNAVAILABLE", ...expected } });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("DEPLOYMENT_VERIFICATION_UNAVAILABLE", expected);
      expect(JSON.stringify([result.body, warn.mock.calls])).not.toContain(TOKEN);
      expect(fetcher.mock.calls.some(([url]) => String(url).includes("api.telegram.org"))).toBe(false);
    });
  }

  describe("a rate limit says how long GitHub asked to wait", () => {
    const limited = (status: number, headers: Record<string, string>) => new Response("{}", { status, headers });
    const detail = async (response: Response, step = "/statuses?") => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { call } = setup({ fail: { [step]: response } });
      const result = await call();
      expect(result.status).toBe(503);
      return result.body.error;
    };

    it("takes Retry-After seconds, and prefers it over x-ratelimit-reset", async () => {
      const reset = String(Math.floor(Date.now() / 1000) + 900);
      expect(await detail(limited(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset, "retry-after": "45" })))
        .toEqual({ code: "DEPLOYMENT_VERIFICATION_UNAVAILABLE", step: "statuses", kind: "http", status: 403, rateLimited: true, retryAfterSeconds: 45 });
    });

    it("counts the seconds left until x-ratelimit-reset, never below zero and never above an hour", async () => {
      const now = Math.floor(Date.now() / 1000);
      const seconds = async (reset: number) => (await detail(limited(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) })))?.retryAfterSeconds;
      const soon = await seconds(now + 120) as number;
      expect(soon).toBeGreaterThanOrEqual(119);
      expect(soon).toBeLessThanOrEqual(121);
      expect(await seconds(now - 500)).toBe(0);
      expect(await seconds(now + 86_400)).toBe(3600);
    });

    it("treats a 429 or 403 with Retry-After as rate limited, and leaves out a hint it cannot read", async () => {
      expect(await detail(limited(429, { "retry-after": "30" }))).toMatchObject({ status: 429, rateLimited: true, retryAfterSeconds: 30 });
      const unreadable = await detail(limited(403, { "x-ratelimit-remaining": "0", "retry-after": "soon", "x-ratelimit-reset": "tomorrow" }));
      expect(unreadable).toMatchObject({ rateLimited: true });
      expect(unreadable).not.toHaveProperty("retryAfterSeconds");
    });

    it("gives a permission 403, or a 5xx with a rate-limit header, no wait", async () => {
      const permission = await detail(limited(403, { "x-ratelimit-remaining": "42", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 60) }));
      expect(permission).toMatchObject({ status: 403, rateLimited: false });
      expect(permission).not.toHaveProperty("retryAfterSeconds");
      const server = await detail(limited(502, { "retry-after": "30", "x-ratelimit-remaining": "0" }));
      expect(server).toMatchObject({ status: 502, rateLimited: false });
      expect(server).not.toHaveProperty("retryAfterSeconds");
    });
  });

  it("names canonicalRepository when the second repository lookup (photo path) fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { call } = setup({ fail: { "/repositories/": call => call === 2 ? new Response("{}", { status: 500 }) : undefined } });
    const result = await call(["release-notes/images/after.png"]);
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ error: { code: "DEPLOYMENT_VERIFICATION_UNAVAILABLE", step: "canonicalRepository", kind: "http", status: 500, rateLimited: false } });
  });

  it("marks an unexpected repository identity as untrusted without leaking its name", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { call } = setup({ fail: { "/repositories/": Response.json({ id: 1, full_name: "other/secret-repo" }) } });
    const result = await call();
    expect(result.body.error).toMatchObject({ code: "DEPLOYMENT_VERIFICATION_UNAVAILABLE", step: "repository", kind: "untrusted" });
    expect(JSON.stringify([result.body, warn.mock.calls])).not.toContain("secret-repo");
  });

  it("reports only the error class for a failure outside the named lookups", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    // A deployment record that is not an object makes the later field reads throw a TypeError.
    const { call } = setup({ fail: { "/check-runs/": Response.json(null) } });
    const result = await call();
    expect(result.status).toBe(503);
    expect(result.body.error).toMatchObject({ code: "DEPLOYMENT_VERIFICATION_UNAVAILABLE", step: "unexpected", kind: "unexpected", errorName: "TypeError" });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("keeps a verified-but-wrong deployment as a 409 with no failure fields or log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { call } = setup({ fail: { "/api/health/live": Response.json({ status: "ok", revision: "c".repeat(40) }) } });
    const result = await call();
    expect(result.status).toBe(409);
    expect(result.body).toEqual({ error: { code: "DEPLOYMENT_NOT_READY" } });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("one second lookup after a 404 for the deployment, its statuses and the receipt", () => {
  afterEach(() => vi.useRealTimers());
  const lookupsOf = (fetcher: ReturnType<typeof setup>["fetcher"], fragment: string) =>
    github(fetcher).filter(([url]) => (fragment.startsWith("=") ? String(url).endsWith(fragment.slice(1)) : String(url).includes(fragment))).length;

  it("passes when the first read is 404 and the second is 200, and records the second lookup in the response and the log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { call, fetcher } = setup({ githubToken: TOKEN, fail: { "/check-runs/": call => call === 1 ? new Response("{}", { status: 404 }) : undefined } });
    const result = await call() as { status: number; body: Record<string, unknown> };
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ ok: true, messageId: 321, lookupRetried: [{ step: "receipt", status: 404 }] });
    expect(lookupsOf(fetcher, "/check-runs/")).toBe(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("DEPLOYMENT_VERIFICATION_RETRIED", { retried: [{ step: "receipt", status: 404 }] });
    expect(JSON.stringify([result.body, warn.mock.calls])).not.toContain(TOKEN);
  });

  it("retries the deployment and its statuses the same way and records each", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { call, fetcher } = setup({ fail: {
      "=/deployments/100": call => call === 1 ? new Response("{}", { status: 404 }) : undefined,
      "/statuses?": call => call === 1 ? new Response("{}", { status: 404 }) : undefined,
    } });
    const result = await call() as { status: number; body: Record<string, unknown> };
    expect(result.status).toBe(200);
    expect(result.body.lookupRetried).toEqual([{ step: "deployment", status: 404 }, { step: "statuses", status: 404 }]);
    expect(lookupsOf(fetcher, "=/deployments/100")).toBe(2);
    expect(lookupsOf(fetcher, "/statuses?")).toBe(2);
  });

  it("answers 503 with step, status and retried after two 404s, and asks exactly twice", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { call, fetcher } = setup({ fail: { "/check-runs/": new Response("{}", { status: 404 }) } });
    const result = await call();
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ error: { code: "DEPLOYMENT_VERIFICATION_UNAVAILABLE", step: "receipt", kind: "http", status: 404, rateLimited: false, retried: true } });
    expect(lookupsOf(fetcher, "/check-runs/")).toBe(2);
    expect(warn).toHaveBeenCalledWith("DEPLOYMENT_VERIFICATION_UNAVAILABLE", { step: "receipt", kind: "http", status: 404, rateLimited: false, retried: true });
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("api.telegram.org"))).toBe(false);
  });

  for (const [label, failure, expected] of [
    ["403 rate limit", new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }), { status: 403, rateLimited: true }],
    ["429", new Response("{}", { status: 429, headers: { "x-ratelimit-remaining": "0" } }), { status: 429, rateLimited: true }],
    ["500", new Response("{}", { status: 500 }), { status: 500, rateLimited: false }],
    ["502", new Response("{}", { status: 502 }), { status: 502, rateLimited: false }],
  ] as const) {
    it(`does not look again after a ${label}`, async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { call, fetcher } = setup({ fail: { "/check-runs/": failure } });
      const result = await call();
      expect(result.status).toBe(503);
      expect(result.body.error).toEqual({ code: "DEPLOYMENT_VERIFICATION_UNAVAILABLE", step: "receipt", kind: "http", ...expected });
      expect(lookupsOf(fetcher, "/check-runs/")).toBe(1);
    });
  }

  it("does not look again after a timeout, a network error or broken JSON", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const failure of [new DOMException("signal timed out", "TimeoutError"), new TypeError("fetch failed"), "not-json" as const]) {
      const { call, fetcher } = setup({ fail: { "/check-runs/": failure } });
      expect((await call()).status).toBe(503);
      expect(lookupsOf(fetcher, "/check-runs/")).toBe(1);
    }
  });

  it("does not look again after a 404 from any other lookup (repository, run, compare, health)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const cases: Array<[string, Parameters<typeof setup>[0], string]> = [
      ["repository", { fail: { "/repositories/": new Response("{}", { status: 404 }) } }, "/repositories/"],
      ["run", { fail: { "/actions/runs/": new Response("{}", { status: 404 }) } }, "/actions/runs/"],
      ["compare", { site: "kyaa", fail: { "/compare/": new Response("{}", { status: 404 }) } }, "/compare/"],
      ["health", { fail: { "/api/health/live": new Response("{}", { status: 404 }) } }, "/api/health/live"],
    ];
    for (const [step, config, fragment] of cases) {
      const { call, fetcher } = setup(config);
      const result = await call();
      expect(result.status, step).toBe(step === "health" ? 409 : 503);
      if (step !== "health") expect(result.body.error, step).toMatchObject({ step, status: 404 });
      if (step !== "health") expect(result.body.error, step).not.toHaveProperty("retried");
      expect(fetcher.mock.calls.filter(([url]) => String(url).includes(fragment)).length, step).toBe(1);
    }
  });

  it("waits the configured delay once before the second lookup, using a fake clock", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { call, fetcher } = setup({ notFoundRetryDelayMs: 1500, fail: { "/check-runs/": call => call === 1 ? new Response("{}", { status: 404 }) : undefined } });
    const pending = call();
    await vi.advanceTimersByTimeAsync(1499);
    expect(lookupsOf(fetcher, "/check-runs/")).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).status).toBe(200);
    expect(lookupsOf(fetcher, "/check-runs/")).toBe(2);
  });
});
