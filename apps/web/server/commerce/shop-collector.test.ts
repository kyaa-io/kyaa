import { describe, expect, it, vi } from "vitest";
import { collectBrandShops, parseCafe24List, readShopSource, SHOP_USER_AGENT } from "./shop-collector";

// The shape of a Cafe24 list page (xans-product-listnormal), trimmed. Names and numbers are example data.
const li = (no: number, name: string, specs: string, extra = "") => `<li id="anchorBoxId_${no}" class="xans-record-">
  <div class="thumbnail"><div class="prdImg"><a href="/product/item-${no}/${no}/category/24/display/1/" name="anchorBoxName_${no}"><img src="//shop.example.com/web/product/medium/202412/${no}.jpg" id="eListPrdImage${no}_1" alt="${name}" class="thumber_1"/><img src="//shop.example.com/web/product/extra/big/202412/${no}b.jpg" alt="${name}" class="thumber_2"/></a></div></div>
  <div class="description"><strong class="name"><a href="/product/item-${no}/${no}/category/24/display/1/" class=""><span class="title displaynone"><span style="font-size:11px;color:#000000;">상품명</span> :</span> <span style="font-size:11px;color:#000000;">${name}</span></a>
  <span class="summary_desc" rel=""></span></strong>
  <ul class="xans-element- xans-product xans-product-listitem spec">${specs}</ul>
  <div class="sold_icore">${extra}</div><div class="icon"><div class="promotion"></div></div></div>
</li>`;
const spec = (label: string, value: string) => `<li class=" xans-record-">\n<strong class="title displaynone"><span style="font-size:11px;color:#000000;">${label}</span> :</strong> <span style="font-size:11px;color:#000000;">${value}</span><span id="span_product_tax_type_text" style=""> </span></li>`;
const soldOut = `<img src="//img.echosting.cafe24.com/design/skin/admin/ko_KR/ico_product_soldout.gif" class="icon_img" alt="품절" />`;
const page = (...items: string[]) => `<html><body><ul class="prdList grid4">${items.join("\n")}</ul></body></html>`;
const store = "https://shop.example.com/";

describe("parseCafe24List", () => {
  it("reads name, price, picture, address and sold out as the store shows them", () => {
    const items = parseCafe24List(page(
      li(106, "RWS WOOL ECO CROP JACKET - BLACK", spec("판매가", "765,000원")),
      li(105, "SIGNATURE SLACKS -  BROWN &amp; IVORY", spec("판매가", "812,000원"), soldOut),
      li(104, "KNIT", spec("판매가", "100,000원") + spec("할인판매가", "80,000원")),
    ), store);
    expect(items).toEqual([
      { externalId: "106", name: "RWS WOOL ECO CROP JACKET - BLACK", price: "765,000원", soldOut: false,
        url: "https://shop.example.com/product/item-106/106/", imageUrl: "https://shop.example.com/web/product/medium/202412/106.jpg" },
      expect.objectContaining({ externalId: "105", name: "SIGNATURE SLACKS - BROWN & IVORY", price: "812,000원", soldOut: true }),
      expect.objectContaining({ externalId: "104", price: "80,000원" }),
    ]);
  });
  it("skips an item without a product address and keeps the picture empty when there is none", () => {
    const noLink = li(9, "X", spec("판매가", "1원")).replaceAll("/product/item-9/9/category/24/display/1/", "#");
    const noImage = li(8, "Y", spec("판매가", "1원")).replace(/<img[^>]*>/g, "");
    expect(parseCafe24List(page(noLink, noImage), store)).toEqual([expect.objectContaining({ externalId: "8", name: "Y", imageUrl: null })]);
  });
});

describe("readShopSource", () => {
  const source = { id: "b0000000-0000-4000-8000-000000000001", platform: "cafe24" as const, storeUrl: store, listPath: "/category/shop/24/" };
  const pages: Record<string, string> = {
    "https://shop.example.com/category/shop/24/": page(li(3, "A", spec("판매가", "1원")), li(2, "B", spec("판매가", "1원"))),
    "https://shop.example.com/category/shop/24/?page=2": page(li(1, "C", spec("판매가", "1원"))),
    "https://shop.example.com/category/shop/24/?page=3": page(),
  };
  const fetcher = vi.fn(async (url: string, _init?: RequestInit) => new Response(pages[url] ?? "", { status: pages[url] === undefined ? 404 : 200 }));
  const pause = async () => undefined;

  it("reads every page until an empty one, as one complete list, with its own user agent", async () => {
    const read = await readShopSource(source, fetcher, pause);
    expect(read).toEqual({ complete: true, error: null, items: [expect.objectContaining({ externalId: "3" }), expect.objectContaining({ externalId: "2" }), expect.objectContaining({ externalId: "1" })] });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[0]![1]).toMatchObject({ headers: { "user-agent": SHOP_USER_AGENT }, redirect: "error" });
  });
  it("stops when a page repeats the last one, and a failure keeps nothing", async () => {
    const repeat = vi.fn(async () => new Response(page(li(3, "A", spec("판매가", "1원")))));
    expect(await readShopSource(source, repeat, pause)).toMatchObject({ complete: true, items: [expect.objectContaining({ externalId: "3" })] });
    expect(repeat).toHaveBeenCalledTimes(2);
    const broken = vi.fn(async (url: string) => url.includes("page=2") ? new Response("", { status: 503 }) : new Response(pages[url]));
    expect(await readShopSource(source, broken, pause)).toEqual({ complete: false, items: [], error: "SOURCE_HTTP_503" });
    expect(await readShopSource(source, async () => { throw new TypeError("network"); }, pause)).toEqual({ complete: false, items: [], error: "SOURCE_UNREACHABLE" });
    expect(await readShopSource(source, async () => new Response(page()), pause)).toEqual({ complete: false, items: [], error: "SOURCE_EMPTY" });
  });
  it("one failing store does not stop the others", async () => {
    const other = { ...source, id: "b0000000-0000-4000-8000-000000000002", storeUrl: "https://other.example.com/" };
    const ingest = vi.fn(async () => ({ succeeded: true }));
    const run = await collectBrandShops({ sources: async () => [other, source], ingest, fetcher, pause });
    expect(run.failed).toBe(true);
    expect(run.results).toEqual([{ source: other.id, ok: false, count: 0, error: "SOURCE_HTTP_404" }, { source: source.id, ok: true, count: 3, error: null }]);
    expect(ingest).toHaveBeenCalledTimes(2);
  });
});
