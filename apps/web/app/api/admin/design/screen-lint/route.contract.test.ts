import { beforeEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { latestScreenLintSchema } from "@/features/design-system/domain/screen-lint-summary";
import { createGetDesignScreenLintHandler } from "@/server/admin/design-screen-lint-route";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock("@/server/g6/analytics-route-dependencies", () => ({ createG6AnalyticsRouteDependencies: () => ({ authorize: state.authorize }) }));
import { GET } from "./route";

const admin = { email: "a@example.invalid", role: "viewer", appUserId: "a0000000-0000-4000-8000-000000000001", allowlistId: "a0000000-0000-4000-8000-000000000002" };
const summary = { generatedAt: "2026-12-21T05:00:00.000Z", baseUrl: "https://dev.kyaa.io", total: 1700, newCount: 2, byScreen: { "home@390": 60 }, byRule: { RT4: 600 }, failures: 0, skipped: 1 };
const request = () => new Request("https://byus.test/api/admin/design/screen-lint", { headers: { authorization: "Bearer t" } });
const github = (routes: Record<string, unknown>) => vi.fn(async (url: string) => {
  const hit = Object.entries(routes).find(([part]) => url.includes(part));
  return hit ? Response.json(hit[1]) : new Response("missing", { status: 404 });
});

beforeEach(() => { state.authorize.mockReset(); state.authorize.mockResolvedValue(admin); });

it("refuses a caller who is not an administrator before asking GitHub", async () => {
  state.authorize.mockRejectedValue(new AuthError("ADMIN_NOT_ALLOWLISTED", 403, "not allowlisted"));
  const fetcher = github({});
  const res = await createGetDesignScreenLintHandler({ authorize: state.authorize, fetcher })(request());
  expect(res.status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});

it("answers the latest published summary in the shape the screen reads, and keeps it for 15 minutes", async () => {
  const fetcher = github({
    "/actions/workflows/design-screen-lint.yml/runs": { workflow_runs: [{ head_sha: "abc123", html_url: "https://github.com/kyaa-io/kyaa/actions/runs/1" }] },
    "/commits/abc123/check-runs": { check_runs: [{ output: { text: JSON.stringify(summary) } }] },
  });
  let clock = 0;
  const handler = createGetDesignScreenLintHandler({ authorize: state.authorize, fetcher, now: () => clock });
  const body = latestScreenLintSchema.parse(await (await handler(request())).json());
  expect(body.run?.summary.total).toBe(1700);
  expect(body.run?.sha).toBe("abc123");
  clock = 14 * 60_000;
  await handler(request());
  expect(fetcher).toHaveBeenCalledTimes(2);
  clock = 16 * 60_000;
  await handler(request());
  expect(fetcher).toHaveBeenCalledTimes(4);
});

it("answers run null before the first DEV run (workflow not on main yet), and 503 when GitHub refuses", async () => {
  const empty = await createGetDesignScreenLintHandler({ authorize: state.authorize, fetcher: github({ "/runs": { workflow_runs: [] } }) })(request());
  expect(await empty.json()).toEqual({ run: null });
  const notYet = await createGetDesignScreenLintHandler({ authorize: state.authorize, fetcher: github({}) })(request());
  expect(await notYet.json()).toEqual({ run: null });
  const down = await createGetDesignScreenLintHandler({ authorize: state.authorize, fetcher: vi.fn(async () => new Response("rate limited", { status: 403 })) })(request());
  expect(down.status).toBe(503);
});

it("wires the route to the admin session gate", async () => {
  vi.stubGlobal("fetch", github({ "/runs": { workflow_runs: [] } }));
  const res = await GET(request());
  expect(res.status).toBe(200);
  expect(state.authorize).toHaveBeenCalledWith(expect.objectContaining({ authorization: "Bearer t" }));
  vi.unstubAllGlobals();
});
