import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const {authorize, rpc} = vi.hoisted(() => ({authorize: vi.fn(), rpc: vi.fn()}));
vi.mock("@/server/g6/analytics-route-dependencies", () => ({ createG6AnalyticsRouteDependencies: () => ({ authorize }) }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({}) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc }) }));
beforeEach(() => {
  vi.resetAllMocks();
  authorize.mockResolvedValue({ appUserId: "actor", allowlistId: "allowlist" });
});
it("binds the month and verified admin to the aggregate RPC", async () => {
  const rows = [{ day: null, ad_id: "7f0c2b1a-1111-4222-8333-944455566677", advertiser: "newbrand", title: "새 광고",
    exposed_sessions: 2, clicks: 5, clicked_sessions: 1, exposed_clicked_sessions: 1 }];
  rpc.mockResolvedValue({ data: rows, error: null });
  const res = await GET(new Request("https://example.test/?month=2026-11"));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual(rows);
  expect(rpc).toHaveBeenCalledWith("read_admin_ad_report", { p_actor: "actor", p_allowlist: "allowlist", p_month: "2026-11-01" });
});
it("rejects an invalid month before reading the ledger", async () => {
  expect((await GET(new Request("https://example.test/?month=2026-00"))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
