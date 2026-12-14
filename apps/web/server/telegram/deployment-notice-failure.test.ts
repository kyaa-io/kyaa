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
function setup({ site = "dev", fail = {} as Record<string, Failure | ((call: number) => Failure | undefined)>, githubToken = undefined as string | undefined } = {}) {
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
  const handler = createDeploymentNoticeHandler({ secret: "operator", botToken: BOT, githubToken, fetcher: fetcher as typeof fetch });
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
    ["deployment 404", { fail: { "=/deployments/100": new Response("{}", { status: 404 }) } }, { step: "deployment", kind: "http", status: 404, rateLimited: false }],
    ["statuses rate limit 403", { fail: { "/statuses?": new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }) } }, { step: "statuses", kind: "http", status: 403, rateLimited: true }],
    ["statuses 429 rate limit", { fail: { "/statuses?": new Response("{}", { status: 429, headers: { "x-ratelimit-remaining": "0" } }) } }, { step: "statuses", kind: "http", status: 429, rateLimited: true }],
    ["receipt 404", { fail: { "/check-runs/": new Response("{}", { status: 404 }) } }, { step: "receipt", kind: "http", status: 404, rateLimited: false }],
    ["403 that is not a rate limit", { fail: { "/check-runs/": new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "42" } }) } }, { step: "receipt", kind: "http", status: 403, rateLimited: false }],
    ["receipt timeout", { fail: { "/check-runs/": new DOMException("signal timed out", "TimeoutError") } }, { step: "receipt", kind: "timeout", rateLimited: false }],
    ["receipt network error", { fail: { "/check-runs/": new TypeError("fetch failed") } }, { step: "receipt", kind: "network", rateLimited: false }],
    ["receipt broken JSON", { fail: { "/check-runs/": "not-json" } }, { step: "receipt", kind: "json", status: 200, rateLimited: false }],
    ["run 502", { fail: { "/actions/runs/": new Response("{}", { status: 502 }) } }, { step: "run", kind: "http", status: 502, rateLimited: false }],
    ["health timeout", { fail: { "/api/health/live": new DOMException("signal timed out", "TimeoutError") } }, { step: "health", kind: "timeout", rateLimited: false }],
    ["health broken JSON", { fail: { "/api/health/live": "not-json" } }, { step: "health", kind: "json", status: 200, rateLimited: false }],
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
