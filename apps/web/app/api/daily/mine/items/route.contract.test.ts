import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rpc = vi.hoisted(() => vi.fn());
const authorize = vi.hoisted(() => vi.fn());
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => ({ rpc, authorize }) }));
import { POST } from "./route";

const account = "11111111-1111-4111-8111-111111111111", itemId = "22222222-2222-4222-8222-222222222222", noticeId = "33333333-3333-4333-8333-333333333333";
const item = { id: itemId, category: "food", brand: "농심", name: "너구리", comment: null, linkUrl: null, region: null, address: null, hours: null, accessNote: null,
  lat: null, lng: null, priceBand: null, isAd: false, sortOrder: 0, verifiedByCreator: true, isPublic: true, updatedAt: "2027-01-01T00:00:00+00:00" };
const refuse = (message: string, code?: string) => Object.assign(new Error(message), { code });
const code = async (response: Response) => (await response.json()).error.code;
beforeEach(() => { vi.stubEnv("KYAA_DAILY_TAB", "true"); vi.stubEnv("KYAA_DAILY_CREATOR_INPUT", "true"); authorize.mockResolvedValue({ appUserId: account }); });
afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); authorize.mockReset(); });

const post = (body: unknown) => POST(new Request("http://localhost/api/daily/mine/items", { method: "POST", body: JSON.stringify(body) }));
const requestId = "44444444-4444-4444-8444-444444444444";
const add = { category: "food", name: "너구리", comment: "", isAd: false };

describe("POST /api/daily/mine/items", () => {
  it("writes as the signed-in account", async () => {
    rpc.mockResolvedValue(item);
    expect((await post({ noticeId, itemId, requestId, item: add })).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("write_my_daily_item", expect.objectContaining({ p_app_user_id: account, p_action: "add", p_notice_id: noticeId, p_item_id: itemId, p_request_id: requestId, p_prior: [] }));
  });
  it("rejects a body that names the account or the evidence of the confirmation", async () => {
    for (const body of [{ noticeId, itemId, requestId, item: add, appUserId: itemId }, { noticeId, itemId, requestId, item: { ...add, creator_confirmed_note: "x" } }, { noticeId, itemId, requestId, item: { ...add, creatorConfirmedNote: "x" } }, { noticeId, item: add }, { noticeId, itemId, item: add }])
      expect((await post(body)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("names the fields that are wrong", async () => {
    const response = await post({ noticeId, itemId, requestId, item: { ...add, name: " ", comment: "가".repeat(301) } });
    expect(response.status).toBe(400);
    expect((await response.json()).error.fields).toEqual(expect.arrayContaining(["name", "comment"]));
    expect(rpc).not.toHaveBeenCalled();
  });
  it("turns the database's refusals into statuses", async () => {
    for (const [message, status, expected] of [["DAILY_MINE_FORBIDDEN", 403, "FAN_WEB_FORBIDDEN"], ["DAILY_MINE_FULL", 400, "DAILY_MINE_FULL"], ["DAILY_MINE_STALE", 409, "FAN_WEB_CONFLICT"], ["boom", 503, "FAN_WEB_UNAVAILABLE"]] as const) {
      rpc.mockRejectedValueOnce(refuse(message));
      const response = await post({ noticeId, itemId, requestId, item: add });
      expect([response.status, await code(response)]).toEqual([status, expected]);
    }
  });
});
