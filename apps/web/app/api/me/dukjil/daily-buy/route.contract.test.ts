import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rpc: vi.fn(), authorize: vi.fn() }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => state }));
import { GET, POST } from "./route";

const appUserId = crypto.randomUUID();
const body = { itemId: crypto.randomUUID(), clickId: crypto.randomUUID(), locale: "ko" };
const url = "https://kyaa.io/api/me/dukjil/daily-buy";
const post = (member: boolean, input: unknown = body) => POST(new Request(url, {
  method: "POST", headers: { "content-type": "application/json", ...(member ? { authorization: "Bearer valid" } : {}) },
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
