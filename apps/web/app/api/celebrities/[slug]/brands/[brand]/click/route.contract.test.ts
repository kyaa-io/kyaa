import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import real from "@/server/commerce/__fixtures__/commerce-real-sql.json";
import { createCommerceHandlers } from "@/server/commerce/routes";

const member = "a1000000-0000-4000-8000-000000000001";
function setup(value: unknown) {
  const rpc = vi.fn(async () => value), authorize = vi.fn(async () => ({ appUserId: member }));
  return { rpc, authorize, handlers: createCommerceHandlers({ rpc, authorize, youtubeChannel: async () => null, liveNow: async () => null }) };
}
const post = (body: unknown, headers?: HeadersInit) => new Request("https://kyaa.test/click", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });

describe("POST /api/celebrities/[slug]/brands/[brand]/click", () => {
  it.each(["clickPaid", "clickReplay", "clickSignedOut", "clickUnknown"] as const)("passes the real %s answer", async key => {
    const response = await setup(real[key]).handlers.click(post({ linkKey: "official" }), "leeyoonmi", "bardot");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(real[key]);
  });
  it("counts a signed-out click and names only the link, never an address or amount", async () => {
    const run = setup(real.clickSignedOut);
    await run.handlers.click(post({ linkKey: "official" }), "leeyoonmi", "bardot");
    expect(run.rpc).toHaveBeenCalledWith("record_brand_link_click", { p_actor: null, p_slug: "leeyoonmi", p_brand: "bardot", p_link: "official" });
    expect((await run.handlers.click(post({ linkKey: "official", points: 500 }), "leeyoonmi", "bardot")).status).toBe(400);
    expect((await run.handlers.click(post({ linkKey: "https://evil.example" }), "leeyoonmi", "bardot")).status).toBe(400);
    expect(run.rpc).toHaveBeenCalledTimes(1);
  });
  it("pays the signed-in member the token names", async () => {
    const run = setup(real.clickPaid);
    await run.handlers.click(post({ linkKey: "official" }, { authorization: "Bearer ok" }), "leeyoonmi", "bardot");
    expect(run.rpc).toHaveBeenCalledWith("record_brand_link_click", expect.objectContaining({ p_actor: member }));
  });
});
