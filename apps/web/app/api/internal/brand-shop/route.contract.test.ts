import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import real from "@/server/commerce/__fixtures__/brand-shop-real-sql.json";
import { createBrandShopCollectHandler } from "@/server/commerce/brand-shop-route";

// Real SQL output (local disposable transaction, FLENO-SHOP-MIRROR-1218) through the routes the web and the collector call.
const secret = "a".repeat(32);
const listPage = `<li id="anchorBoxId_106" class="xans-record-"><a href="/product/item-106/106/category/24/display/1/"><img src="//shop.example.com/web/product/medium/202412/106.jpg" alt="JACKET"/></a>
<strong class="name"><a href="/product/item-106/106/category/24/display/1/"><span>JACKET</span></a></strong><ul><li><strong class="title displaynone"><span>판매가</span> :</strong> <span>765,000원</span></li></ul></li>`;
const post = (token = secret) => new Request("https://kyaa.test/api/internal/brand-shop", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: "{}" });

describe("POST /api/internal/brand-shop", () => {
  const setup = (env: Record<string, string> = { SNS_INGEST_SECRET: secret }) => {
    const rpc = vi.fn(async (name: string): Promise<unknown> => name === "read_brand_shop_sources" ? real.sources : real.ingest);
    const fetcher = vi.fn(async (url: string) => new Response(url.includes("page=") ? "" : listPage));
    return { rpc, fetcher, POST: createBrandShopCollectHandler(rpc, fetcher, env, async () => undefined) };
  };
  it("stays closed without the dedicated key", async () => {
    expect((await setup({}).POST(post())).status).toBe(503);
    const run = setup();
    expect((await run.POST(post("b".repeat(32)))).status).toBe(401);
    expect(run.rpc).not.toHaveBeenCalled();
    expect(run.fetcher).not.toHaveBeenCalled();
  });
  it("reads the registered store and hands the whole list to the import", async () => {
    const run = setup();
    const response = await run.POST(post());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ failed: false, results: [{ source: real.sources[0]!.id, ok: true, count: 1, error: null }] });
    expect(run.fetcher.mock.calls[0]![0]).toBe("https://shop.example.com/category/shop/24/");
    expect(run.rpc).toHaveBeenLastCalledWith("ingest_brand_shop", { p_source: real.sources[0]!.id, p_complete: true, p_error: null,
      p_items: [{ externalId: "106", name: "JACKET", price: "765,000원", soldOut: false, url: "https://shop.example.com/product/item-106/106/", imageUrl: "https://shop.example.com/web/product/medium/202412/106.jpg" }] });
  });
  it("records a store that failed and answers 503 so the collector retries", async () => {
    const run = setup();
    run.fetcher.mockImplementation(async () => new Response("", { status: 503 }));
    run.rpc.mockImplementation(async (name: string): Promise<unknown> => name === "read_brand_shop_sources" ? real.sources : real.failed);
    expect((await run.POST(post())).status).toBe(503);
    expect(run.rpc).toHaveBeenLastCalledWith("ingest_brand_shop", { p_source: real.sources[0]!.id, p_complete: false, p_error: "SOURCE_HTTP_503", p_items: [] });
  });
});
