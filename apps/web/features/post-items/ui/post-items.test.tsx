import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicItem, PublicItems } from "../domain/post-items";
import { PostItemsImageFrame, PostItemsProvider, PostItemsSection } from "./post-items";

afterEach(cleanup);
const base = { brand: null, priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: false } as const;
const jacket: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000001", category: "fashion", brand: "브랜드명 A", name: "벨티드 재킷", priceBand: "20만원대", linkUrl: "https://shop.example/a", comment: "가을엔 이 재킷", sortOrder: 0 };
const ad: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000002", category: "beauty", name: "립 밤", isAd: true, sortOrder: 1 };
const cafe: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000003", category: "place", name: "카페 엘리나", region: "성수동", address: "서울 성동구 성수이로 1", accessNote: "성수역 도보 5분", hours: "11:00 – 21:00", lat: 37.544, lng: 127.056, sortOrder: 2 };
const info = (items: PublicItem[], extra: Partial<PublicItems> = {}): PublicItems => ({ items, editedAt: "2026-12-23T10:52:15+09:00", editedByKind: "kyaa", sourceUrl: "https://www.instagram.com/elina/p/Cabc123/", sourcePlatform: "instagram", ...extra });
const draw = (value: PublicItems | null, locale: "ko" | "en" = "ko", hasPhoto = true) => render(<PostItemsProvider info={value} locale={locale} hasPhoto={hasPhoto}>
  <PostItemsImageFrame><img src="/a.webp" alt="" /></PostItemsImageFrame>
  {value && <PostItemsSection sourceHref={null} />}
</PostItemsProvider>);

describe("post items on a post", () => {
  it("draws nothing around the photo when the post has no item", () => {
    const { container } = draw(null);
    expect(container.querySelector("[data-post-items-overlay]")).toBeNull();
    expect(container.querySelector("[data-post-items]")).toBeNull();
    expect(container.querySelector("[data-post-items-frame]")).not.toHaveAttribute("data-active");
  });
  it("shows the item count and the first place over the photo, and the kinds with items in order", () => {
    const { container } = draw(info([cafe, ad, jacket]));
    const overlay = container.querySelector("[data-post-items-overlay]") as HTMLElement;
    expect(within(overlay).getByRole("button", { name: "아이템 3" })).toBeInTheDocument();
    expect(within(overlay).getByRole("button", { name: "카페 엘리나 · 성수동" })).toBeInTheDocument();
    const rows = [...container.querySelectorAll("[data-post-items] li[data-row]")].map(row => row.textContent);
    expect(rows).toEqual(["입은 것브랜드명 A 벨티드 재킷", "뷰티립 밤", "간 곳카페 엘리나\n성수동"]);
  });
  it("names who edited and when, and offers the original post", () => {
    draw(info([jacket]));
    expect(screen.getByText("정보 수정 12월 23일 · Kyaa 정리")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /인스타그램 원본 보기/ })).toHaveAttribute("href", "https://www.instagram.com/elina/p/Cabc123/");
    cleanup();
    draw(info([jacket], { editedByKind: "creator" }));
    expect(screen.getByText("정보 수정 12월 23일 · 크리에이터 직접")).toBeInTheDocument();
  });
  it("opens a kind's sheet with the price range, the note and where to buy", () => {
    draw(info([jacket, ad]));
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    const dialog = screen.getByRole("dialog", { name: "입은 것" });
    expect(within(dialog).getByText("20만원대")).toBeInTheDocument();
    expect(within(dialog).getByText("가을엔 이 재킷")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /구매처 보기/ })).toHaveAttribute("href", "https://shop.example/a");
  });
  it("marks an ad item", () => {
    draw(info([ad]));
    fireEvent.click(screen.getByRole("button", { name: /뷰티/ }));
    expect(within(screen.getByRole("dialog")).getByText("광고")).toBeInTheDocument();
  });
  it("opens the place card from the label, then the map app sheet with Korean services first", () => {
    draw(info([cafe]));
    fireEvent.click(screen.getByRole("button", { name: "카페 엘리나 · 성수동" }));
    const card = screen.getByRole("dialog", { name: "간 곳" });
    expect(within(card).getByText("성수역 도보 5분 · 11:00 – 21:00")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "길찾기" }));
    const sheet = screen.getByRole("dialog", { name: "지도 앱 선택" });
    expect([...sheet.querySelectorAll("[data-map-app]")].map(row => (row as HTMLElement).dataset.mapApp)).toEqual(["naver", "kakao", "google", "copy"]);
    expect(sheet.querySelector('[data-map-app="kakao"]')?.getAttribute("href")).toContain("https://map.kakao.com/link/to/");
  });
  it("starts the map app list with Google outside Korean", () => {
    draw(info([cafe]), "en");
    fireEvent.click(screen.getByRole("button", { name: "카페 엘리나 · 성수동" }));
    fireEvent.click(screen.getByRole("button", { name: "View on map" }));
    const sheet = screen.getByRole("dialog", { name: "Choose a map app" });
    expect([...sheet.querySelectorAll("[data-map-app]")].map(row => (row as HTMLElement).dataset.mapApp)).toEqual(["google", "naver", "kakao", "copy"]);
  });
  it("puts no overlay on a post without a photo", () => {
    const { container } = draw(info([jacket]), "ko", false);
    expect(container.querySelector("[data-post-items-overlay]")).toBeNull();
    expect(container.querySelector("[data-post-items]")).not.toBeNull();
  });
  it("lets the pills over the photo take presses although the overlay itself lets them through to the photo", () => {
    // jsdom does not compute CSS modules, so the rule is read from the source: a pointer-events: none overlay was inherited by the pills and nothing could be pressed.
    const css = readFileSync("features/post-items/ui/post-items.module.css", "utf8");
    expect(css).toMatch(/\.overlay\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.overlay\s*>\s*\*\s*\{\s*pointer-events:\s*auto/);
  });
});
