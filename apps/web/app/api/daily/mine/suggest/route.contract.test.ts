import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rpc = vi.hoisted(() => vi.fn());
const authorize = vi.hoisted(() => vi.fn());
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => ({ rpc, authorize }) }));
import { GET } from "./route";

const account = "11111111-1111-4111-8111-111111111111";
const refuse = (message: string, code?: string) => Object.assign(new Error(message), { code });
beforeEach(() => { vi.stubEnv("KYAA_DAILY_TAB", "true"); vi.stubEnv("KYAA_DAILY_CREATOR_INPUT", "true"); authorize.mockResolvedValue({ appUserId: account }); });
afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); authorize.mockReset(); });

const get = (query: string) => GET(new Request(`http://localhost/api/daily/mine/suggest?${query}`));
const found = { name: "너구리", brand: "농심", region: null, address: null, hours: null, linkUrl: null, imageUrl: null };

describe("GET /api/daily/mine/suggest", () => {
  it("searches from two characters", async () => {
    expect((await get("category=food&q=%EB%84%88")).status).toBe(400);
    expect((await get("category=food&q=%20%20")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ items: [found] });
    expect(await (await get("category=food&q=%EB%84%88%EA%B5%AC")).json()).toEqual({ items: [found] });
  });
  it("refuses a result that says more than the form needs", async () => {
    rpc.mockResolvedValue({ items: [{ ...found, comment: "남의 한마디" }] });
    const response = await get("category=food&q=ab");
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain("남의 한마디");
  });
  it("refuses an account that is not a creator", async () => {
    rpc.mockRejectedValue(refuse("DAILY_MINE_FORBIDDEN", "42501"));
    expect((await get("category=food&q=ab")).status).toBe(403);
  });
});
