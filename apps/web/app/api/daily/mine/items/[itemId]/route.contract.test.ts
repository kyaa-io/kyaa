import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rpc = vi.hoisted(() => vi.fn());
const authorize = vi.hoisted(() => vi.fn());
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => ({ rpc, authorize }) }));
import { GET, PATCH } from "./route";

const account = "11111111-1111-4111-8111-111111111111", itemId = "22222222-2222-4222-8222-222222222222";
const item = { id: itemId, category: "food", brand: "농심", name: "너구리", comment: null, linkUrl: null, region: null, address: null, hours: null, accessNote: null,
  lat: null, lng: null, priceBand: null, isAd: false, sortOrder: 0, verifiedByCreator: true, isPublic: true, updatedAt: "2027-01-01T00:00:00+00:00" };
const refuse = (message: string, code?: string) => Object.assign(new Error(message), { code });
beforeEach(() => { vi.stubEnv("KYAA_DAILY_TAB", "true"); vi.stubEnv("KYAA_DAILY_CREATOR_INPUT", "true"); authorize.mockResolvedValue({ appUserId: account }); });
afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); authorize.mockReset(); });

const context = (id = itemId) => ({ params: Promise.resolve({ itemId: id }) });
const url = `http://localhost/api/daily/mine/items/${itemId}`;
const patch = (body: unknown) => PATCH(new Request(url, { method: "PATCH", body: JSON.stringify(body) }), context());
const updatedAt = "2027-01-01T00:00:00+00:00", requestId = "44444444-4444-4444-8444-444444444444", earlier = "55555555-5555-4555-8555-555555555555";

describe("/api/daily/mine/items/[itemId]", () => {
  it("reads an own item, and hides one that is not there", async () => {
    rpc.mockResolvedValueOnce(item).mockResolvedValueOnce(null);
    expect((await GET(new Request(url), context())).status).toBe(200);
    expect((await GET(new Request(url), context())).status).toBe(404);
  });
  it("passes the read time along and answers 409 when someone else wrote first", async () => {
    rpc.mockRejectedValue(refuse("DAILY_MINE_STALE", "P0001"));
    const response = await patch({ action: "confirm", updatedAt, requestId });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: { code: "FAN_WEB_CONFLICT" } });
    expect(rpc).toHaveBeenCalledWith("write_my_daily_item", expect.objectContaining({ p_action: "confirm", p_item_id: itemId, p_updated_at: updatedAt, p_request_id: requestId, p_prior: [] }));
  });
  it("names the request, and the earlier saves of the form that got no answer", async () => {
    rpc.mockResolvedValue(item);
    expect((await patch({ action: "edit", updatedAt, requestId, prior: [earlier], item: { category: "food", name: "너구리", comment: "", isAd: false } })).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("write_my_daily_item", expect.objectContaining({ p_action: "edit", p_request_id: requestId, p_prior: [earlier] }));
    rpc.mockClear();
    for (const body of [{ action: "hide", updatedAt }, { action: "hide", updatedAt, requestId, prior: [earlier] }, { action: "edit", updatedAt, item: {} }]) expect((await patch(body)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("takes no item values with confirm, hide or undo", async () => {
    for (const action of ["confirm", "hide", "undo"]) expect((await patch({ action, updatedAt, requestId, item: {} })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rejects an address that is not https", async () => {
    const response = await patch({ action: "edit", updatedAt, requestId, item: { category: "food", name: "너구리", comment: "", isAd: false, linkUrl: "http://nongshim.com" } });
    expect((await response.json()).error.fields).toEqual(["linkUrl"]);
    expect(rpc).not.toHaveBeenCalled();
  });
});
