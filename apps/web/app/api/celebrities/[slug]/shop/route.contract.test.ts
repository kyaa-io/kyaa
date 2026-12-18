import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import real from "@/server/commerce/__fixtures__/brand-shop-real-sql.json";
import { brandShopSchema, noShop } from "@/features/commerce/domain/shop";
import { createBrandShopReadHandler } from "@/server/commerce/brand-shop-route";

// Real SQL output (local disposable transaction, FLENO-SHOP-MIRROR-1218) through the route the fan page '상품' tab reads.
describe("GET /api/celebrities/[slug]/shop", () => {
  it("passes the real answer and reads a page without a store as an empty shop", async () => {
    const response = await createBrandShopReadHandler(async () => real.shop)(new Request("https://kyaa.test/api/celebrities/fleno/shop"), "fleno");
    expect(response.status).toBe(200);
    const body = brandShopSchema.parse(await response.json());
    expect(body.products.map(product => [product.id, product.isNew, product.soldOut])).toEqual([["107", true, false], ["106", false, false], ["105", false, true]]);
    expect(await (await createBrandShopReadHandler(async () => real.none)(new Request("https://kyaa.test/x"), "fleno")).json()).toEqual(noShop);
  });
  it("refuses a bad slug and hides a malformed database answer", async () => {
    const rpc = vi.fn(async () => real.shop);
    expect((await createBrandShopReadHandler(rpc)(new Request("https://kyaa.test/x"), "Bad Slug")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect((await createBrandShopReadHandler(async () => ({ products: 1 }))(new Request("https://kyaa.test/x"), "fleno")).status).toBe(503);
  });
});
