// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import real from "@/server/commerce/__fixtures__/brand-shop-real-sql.json";

const state = vi.hoisted(() => ({ data: undefined as unknown, error: false, commerce: undefined as unknown, clicks: [] as string[] }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({
  useGroupResource: (url: string) => url.includes("/commerce")
    ? { data: state.commerce, error: false, retry: () => undefined }
    : { data: state.data, error: state.error, retry: () => undefined },
  useGroupRequest: () => ({ ownerKey: "member", request: (url: string) => { state.clicks.push(url); return Promise.resolve({ recorded: true, points: 5, capped: false, reason: null, replayed: false }); } }),
}));
import { brandShopSchema, noShop } from "../domain/shop";
import { BrandShopPanel, BrandShopPreview } from "./brand-shop";
import { BrandShopSeed, useHasBrandShop } from "./use-brand-shop";

const shop = brandShopSchema.parse(real.shop);
const storeBrand = (url: string, received = false) => ({ brands: [{ slug: "fleno", relationship: "founder", name: "FLENO", category: "", summary: "", logoUrl: null, images: [],
  links: [{ key: "official", kind: "official", label: "fleno.co.kr", url }], received }], broadcasts: [], upcoming: [], reward: { points: 5, dailyLimit: 5, remaining: 5 } });
beforeEach(() => { state.data = shop; state.error = false; state.commerce = undefined; state.clicks = []; });
afterEach(cleanup);

it("shows each product in the store's order and words; the whole card opens the store's page, tagged with its product number", () => {
  const { container } = render(<BrandShopPanel slug="fleno" name="FLENO" locale="ko" />);
  const cards = [...container.querySelectorAll("[data-shop-product]")].map(card => card.getAttribute("data-shop-product"));
  expect(cards).toEqual(["107", "106", "105"]);
  const link = screen.getByRole("link", { name: /^SIGNATURE WOOL STITCH PIN TUCK FLARE SLACKS - +BROWN, 812,000원, 공식몰에서 보기, 새 창$/ });
  expect(link).toHaveAttribute("href", "https://shop.example.com/product/item-105/105/?utm_content=shop.105");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link.closest("[data-outbound-campaign]")).toHaveAttribute("data-outbound-campaign", "fleno");
  expect(screen.getByText("812,000원")).toBeInTheDocument();
  expect(screen.queryByText("구매하기")).toBeNull();
  expect(screen.getByRole("link", { name: "공식몰 가기, 새 창" })).toHaveAttribute("href", "https://shop.example.com/");
});

it("'공식몰 가기' is the page's rewarded brand visit when the page lists the same store as a brand", () => {
  state.commerce = storeBrand("https://www.shop.example.com/");
  const { container } = render(<BrandShopPanel slug="fleno" name="FLENO" locale="ko" />);
  expect(container.textContent).toContain("+5");
  screen.getByRole("link", { name: "공식몰 가기, 새 창" }).click();
  expect(state.clicks).toEqual(["/api/celebrities/fleno/brands/fleno/click"]);
});

it("a store the page does not list as a brand sends no reward click", () => {
  state.commerce = storeBrand("https://other.example.com/");
  const { container } = render(<BrandShopPanel slug="fleno" name="FLENO" locale="ko" />);
  expect(container.textContent).not.toContain("+5");
  screen.getByRole("link", { name: "공식몰 가기, 새 창" }).click();
  expect(state.clicks).toEqual([]);
});

it("the home preview is the first four products with a link to the tab, and nothing for a page without a store", () => {
  const many = { ...shop, products: [...shop.products, ...shop.products.map(product => ({ ...product, id: `9${product.id}` }))] };
  const wrap = (value: typeof shop | undefined) => function Wrapper({ children }: { children: ReactNode }) { return <BrandShopSeed slug="fleno" value={value}>{children}</BrandShopSeed>; };
  state.data = many;
  const { container } = render(<BrandShopPreview slug="fleno" name="FLENO" locale="ko" />, { wrapper: wrap(many) });
  expect(container.querySelectorAll("[data-shop-product]")).toHaveLength(4);
  expect(screen.getByRole("link", { name: /전체 보기/ })).toHaveAttribute("href", "/fleno?tab=shop&locale=ko");
  cleanup();
  const none = render(<BrandShopPreview slug="fleno" name="FLENO" locale="ko" />, { wrapper: wrap(noShop) });
  expect(none.container).toBeEmptyDOMElement();
});

it("marks only the newly listed product NEW and the sold-out one 품절", () => {
  const { container } = render(<BrandShopPanel slug="fleno" name="FLENO" locale="ko" />);
  const tags = (id: string) => [...container.querySelectorAll(`[data-shop-product="${id}"] [data-fan-tag]`)].map(tag => tag.textContent);
  expect(tags("107")).toEqual(["NEW"]);
  expect(tags("106")).toEqual([]);
  expect(tags("105")).toEqual(["품절"]);
});

it("shows each product photo whole in a plain frame, with no blurred copy behind it", () => {
  const { container } = render(<BrandShopPanel slug="fleno" name="FLENO" locale="ko" />);
  expect(container.querySelectorAll("[data-shop-photo] > img").length).toBeGreaterThan(0);
  expect(container.querySelector("[data-media-backdrop], [data-media-fill]")).toBeNull();
});

it("an empty shop is one empty line and a failed read offers a retry", () => {
  state.data = noShop;
  render(<BrandShopPanel slug="fleno" name="FLENO" locale="ko" />);
  expect(screen.getByText("아직 가져온 상품이 없어요")).toBeInTheDocument();
  cleanup();
  state.data = undefined; state.error = true;
  render(<BrandShopPanel slug="fleno" name="FLENO" locale="ko" />);
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
});

it("the tab shows only for the page whose server read found products", () => {
  const wrap = (value: typeof shop | undefined) => function Wrapper({ children }: { children: ReactNode }) { return <BrandShopSeed slug="fleno" value={value}>{children}</BrandShopSeed>; };
  expect(renderHook(() => useHasBrandShop("fleno"), { wrapper: wrap(shop) }).result.current).toBe(true);
  expect(renderHook(() => useHasBrandShop("other"), { wrapper: wrap(shop) }).result.current).toBe(false);
  expect(renderHook(() => useHasBrandShop("fleno"), { wrapper: wrap(noShop) }).result.current).toBe(false);
  expect(renderHook(() => useHasBrandShop("fleno"), { wrapper: wrap(undefined) }).result.current).toBe(false);
});
