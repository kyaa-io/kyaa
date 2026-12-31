import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rpc: vi.fn(), authorize: vi.fn() }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => state }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({ REQUEST_HASH_SECRET: "daily-buy-test-secret" }) }));
import { rateBucketHashes } from "@/server/analytics/product-event-route";
import { GET, POST } from "./route";

const appUserId = crypto.randomUUID();
const body = { itemId: crypto.randomUUID(), clickId: crypto.randomUUID(), locale: "ko" };
const url = "https://kyaa.io/api/me/dukjil/daily-buy";
const post = (member: boolean, input: unknown = body, ip?: string) => POST(new Request(url, {
  method: "POST", headers: { ...(ip ? { "x-byus-client-ip": ip } : {}), "content-type": "application/json", ...(member ? { authorization: "Bearer valid" } : {}) },
  body: JSON.stringify(input),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("KYAA_DAILY_TAB", "true");
  vi.stubEnv("KYAA_AD_CLICK_REWARD_ENABLED", "true");
  state.authorize.mockResolvedValue({ appUserId });
  state.rpc.mockResolvedValue({ points: 0, capped: false, reason: null, replayed: false });
});
afterEach(() => vi.unstubAllEnvs());

it.each([true, false])("records clicks with the server's identity (member %s)", async member => {
  expect((await post(member)).status).toBe(200);
  expect(state.rpc).toHaveBeenCalledWith("record_daily_buy_click", {
    p_actor: member ? appUserId : null, p_item: body.itemId, p_click: body.clickId, p_locale: "ko", p_enabled: true,
  });
});
it("keeps measurement on with the ad reward switch off", async () => {
  vi.stubEnv("KYAA_AD_CLICK_REWARD_ENABLED", undefined);
  expect((await GET(new Request(url))).status).toBe(404);
  expect((await post(true)).status).toBe(200);
  expect(state.rpc).toHaveBeenCalledWith("record_daily_buy_click", expect.objectContaining({ p_enabled: false }));
});
it("rejects caller-supplied identity and policy", async () => {
  expect((await post(false, { ...body, appUserId, enabled: true })).status).toBe(400);
  expect(state.rpc).not.toHaveBeenCalled();
});
it("reads the member's claimed items privately", async () => {
  const today = { kstDate: "2026-12-31", points: 5, dailyLimit: 10, remaining: 9, claimed: [body.itemId] };
  state.rpc.mockResolvedValue(today);
  const response = await GET(new Request(url, { headers: { authorization: "Bearer valid" } }));
  expect(await response.json()).toEqual(today);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(state.rpc).toHaveBeenCalledWith("read_daily_buy_rewards_today", { p_actor: appUserId });
});

it.each([false, true])("checks the shared IP and holder before writing (member %s)", async member => {
  const ip = "203.0.113.7";
  const buckets = rateBucketHashes("daily-buy-test-secret", new Request(url, {
    headers: { "x-byus-client-ip": ip },
  }), member ? { appUserId } : null, null)!;
  const budget = "consume_product_event_rate_budget";
  const ipCall = [budget, { p_bucket_hash: buckets.ip, p_scope: "ip" }];
  const holderCall = [budget, { p_bucket_hash: buckets.holder, p_scope: "holder" }];
  state.rpc.mockResolvedValueOnce(false);
  expect((await post(member, body, ip)).status).toBe(204);
  expect(state.rpc.mock.calls).toEqual([ipCall]);

  state.rpc.mockClear().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const dropped = await post(member, { ...body, clickId: crypto.randomUUID() }, ip);
  expect(dropped.status).toBe(204);
  expect(await dropped.text()).toBe("");
  expect(state.rpc.mock.calls).toEqual([ipCall, holderCall]);

  state.rpc.mockClear().mockResolvedValueOnce(true).mockResolvedValueOnce(true);
  expect((await post(member, body, ip)).status).toBe(200);
  expect(state.rpc.mock.calls).toEqual([ipCall, holderCall, ["record_daily_buy_click", expect.any(Object)]]);
});

it("does not write an unmetered click when the budget RPC fails", async () => {
  state.rpc.mockRejectedValueOnce(new Error("unavailable"));
  expect((await post(false, body, "203.0.113.7")).status).toBe(503);
  expect(state.rpc).toHaveBeenCalledTimes(1);
  expect(state.rpc).toHaveBeenCalledWith("consume_product_event_rate_budget", expect.objectContaining({ p_scope: "ip" }));
});
