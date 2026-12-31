import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { outboundFollowups } from "@/features/analytics/client/record-link-click";
import { AdRewardReleaseProvider } from "@/features/home/ui/ad-reward-release";
import type { PublicItem, PublicItems } from "../domain/post-items";
import { PostItemsCounts, PostItemsDiscovery, PostItemsImageFrame, PostItemsProvider, PostItemsSection } from "./post-items";

/** What the screen translation answers; empty leaves every text as stored (also the failure case). */
const translated = vi.hoisted(() => new Map<string, string>());
vi.mock("@/features/content-safety/ui/use-automatic-translation", () => ({ useAutomaticTranslation: ({ texts }: { texts: readonly string[] }) => ({ observeElement: () => {}, showing: translated.size > 0, texts: texts.map(text => translated.get(text) ?? text) }) }));

const session = vi.hoisted(() => ({ authenticated: false, request: vi.fn() }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({ useGroupRequest: () => ({ request: session.request, ready: true, authenticated: session.authenticated, ownerKey: "member:1" }) }));

afterEach(() => { cleanup(); translated.clear(); session.authenticated = false; });
const base = { brand: null, priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: false } as const;
const jacket: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000001", category: "fashion", brand: "브랜드명 A", name: "벨티드 재킷", priceBand: "20만원대", linkUrl: "https://shop.example/a", comment: "가을엔 이 재킷", sortOrder: 0 };
const ad: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000002", category: "beauty", name: "립 밤", isAd: true, sortOrder: 1 };
const cafe: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000003", category: "place", name: "카페 엘리나", region: "성수동", address: "서울 성동구 성수이로 1", accessNote: "성수역 도보 5분", hours: "11:00 – 21:00", lat: 37.544, lng: 127.056, sortOrder: 2 };
const info = (items: PublicItem[], extra: Partial<PublicItems> = {}): PublicItems => ({ items, editedAt: "2026-12-23T10:52:15+09:00", editedByKind: "kyaa", sourceUrl: "https://www.instagram.com/elina/p/Cabc123/", sourcePlatform: "instagram", ...extra });
const draw = (value: PublicItems | null, locale: "ko" | "en" = "ko", hasPhoto = true, loading = false) => render(<PostItemsProvider info={value} loading={loading} locale={locale} hasPhoto={hasPhoto}>
  <PostItemsImageFrame><img src="/a.webp" alt="" /></PostItemsImageFrame>
  <PostItemsSection sourceHref={null} />
</PostItemsProvider>);
const bakery: PublicItem = { ...cafe, id: "00000000-0000-4000-8000-000000000004", name: "성수 베이커리", region: "성수동", sortOrder: 3 };

describe("post items on a post", () => {
  it("shows place names and areas in the reader's language and searches maps with the stored words", () => {
    translated.set("카페 엘리나", "Cafe Elina").set("성수동", "Seongsu-dong");
    const { container } = draw(info([cafe, jacket]), "en");
    const overlay = within(container.querySelector("[data-post-items-overlay]") as HTMLElement);
    expect(container.querySelector('[data-category="place"]')?.textContent).toContain("Cafe ElinaSeongsu-dong");
    expect(container.querySelector('[data-category="fashion"]')?.textContent).toContain("벨티드 재킷");
    fireEvent.click(overlay.getByRole("button", { name: "Cafe Elina · Seongsu-dong" }));
    const card = document.querySelector("[data-place-card]") as HTMLElement;
    expect(within(card).getByText("Cafe Elina")).toBeInTheDocument();
    expect(within(card).getByText("Seongsu-dong")).toBeInTheDocument();
    expect(decodeURIComponent(card.querySelector("iframe")!.getAttribute("src")!)).toContain("37.544,127.056");
  });
  it("draws nothing around the photo when the post has no item", () => {
    const { container } = draw(null);
    expect(container.querySelector("[data-post-items-overlay]")).toBeNull();
    expect(container.querySelector("[data-post-items]")).toBeNull();
    expect(container.querySelector("[data-post-items-frame]")).not.toHaveAttribute("data-active");
  });
  it("counts only non-place items in a mixed post and keeps the detail rows in order", () => {
    const latte: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000005", category: "food", name: "라떼", brand: "카페 엘리나", sortOrder: 4 };
    const { container } = draw(info([cafe, ad, latte, jacket]));
    const overlay = container.querySelector("[data-post-items-overlay]") as HTMLElement;
    expect(within(overlay).getByRole("button", { name: "아이템 3" })).toBeInTheDocument();
    expect(within(overlay).getByRole("button", { name: "카페 엘리나 · 성수동" })).toBeInTheDocument();
    const rows = [...container.querySelectorAll("[data-post-items] li[data-row]")].map(row => row.textContent);
    expect(rows).toEqual(["입은 것브랜드명 A 벨티드 재킷", "먹은 것카페 엘리나 라떼", "뷰티립 밤", "간 곳카페 엘리나성수동"]);
  });
  it("keeps the remaining place count beside the product count in a mixed post", () => {
    const { container } = draw(info([jacket, cafe, bakery]));
    const overlay = within(container.querySelector("[data-post-items-overlay]") as HTMLElement);
    expect(overlay.getByRole("button", { name: "아이템 1" })).toBeInTheDocument();
    fireEvent.click(overlay.getByRole("button", { name: "카페 엘리나 외 1곳" }));
    expect(screen.getByRole("dialog", { name: "간 곳 1/2" })).toBeInTheDocument();
  });
  it("shows only the existing English item chip on a beauty-only post", () => {
    const beautyItems = Array.from({ length: 15 }, (_, index) => ({ ...ad, id: `beauty-${index}` }));
    const { container } = draw(info(beautyItems), "en");
    const overlay = container.querySelector("[data-post-items-overlay]") as HTMLElement;
    expect(within(overlay).getAllByRole("button")).toEqual([within(overlay).getByRole("button", { name: "Items 15" })]);
  });
  it("names who edited and when, and offers the original post", () => {
    draw(info([jacket]));
    expect(screen.getByText("정보 수정 12월 23일 · Kyaa 정리")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /인스타그램 원본 보기/ })).toHaveAttribute("href", "https://www.instagram.com/elina/p/Cabc123/");
    cleanup();
    draw(info([jacket], { editedByKind: "creator" }));
    expect(screen.getByText("정보 수정 12월 23일 · 크리에이터 직접")).toBeInTheDocument();
  });
  it("lists a kind's items with their photo, brand, name and price, then opens one with the note and where to buy", () => {
    const { container } = draw(info([{ ...jacket, imageUrl: "https://img.example/a.webp" }, ad]));
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    const dialog = screen.getByRole("dialog", { name: "입은 것" });
    expect(within(dialog).getByText("20만원대")).toBeInTheDocument();
    expect(within(dialog).queryByText("가을엔 이 재킷")).toBeNull();
    expect(document.querySelector('[data-item-thumb="photo"] img')).toHaveAttribute("src", "https://img.example/a.webp");
    fireEvent.click(within(dialog).getByRole("button", { name: /벨티드 재킷/ }));
    expect(within(dialog).getByText("가을엔 이 재킷")).toBeInTheDocument();
    expect(within(dialog).getByText("가격은 판매처 기준이며 달라질 수 있어요")).toBeInTheDocument();
    const buy = within(dialog).getByRole("link", { name: /구매처 보기/ });
    expect(buy).toHaveAttribute("href", "https://shop.example/a");
    expect(buy.closest("[data-outbound-placement]")).toHaveAttribute("data-outbound-kind", "website");
    fireEvent.click(within(dialog).getByRole("button", { name: "목록으로" }));
    expect(within(dialog).getByRole("button", { name: /벨티드 재킷/ })).toHaveFocus();
    expect(container).toBeTruthy();
  });
  it("holds the photo box with the kind's icon until the photo arrives, and keeps the icon when it fails", () => {
    draw(info([{ ...jacket, imageUrl: "https://img.example/a.webp" }, { ...jacket, id: ad.id, imageUrl: "https://img.example/b.webp" }]));
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    const [first, second] = [...document.querySelectorAll<HTMLElement>("[data-item-thumb]")];
    expect(first).toHaveAttribute("data-loading");
    expect(first.querySelector("svg")).not.toBeNull();
    fireEvent.load(first.querySelector("img")!);
    expect(first).not.toHaveAttribute("data-loading");
    expect(first.querySelector("svg")).toBeNull();
    fireEvent.error(second.querySelector("img")!);
    expect(second).toHaveAttribute("data-item-thumb", "icon");
    expect(second.querySelector("img")).toBeNull();
    expect(second.querySelector("svg")).not.toBeNull();
  });
  it("asks for the stored photo when the small copy fails, and keeps the icon only when that fails too", () => {
    const stored = "https://img1.shopcider.com/product/a.jpg";
    draw(info([{ ...jacket, imageUrl: stored }]));
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    const box = document.querySelector<HTMLElement>("[data-item-thumb]")!;
    expect(box.querySelector("img")).toHaveAttribute("src", `${stored}?x-oss-process=image/resize,w_288`);
    fireEvent.error(box.querySelector("img")!);
    expect(box.querySelector("img")).toHaveAttribute("src", stored);
    expect(box).toHaveAttribute("data-loading");
    expect(box.querySelector("svg")).not.toBeNull();
    fireEvent.load(box.querySelector("img")!);
    expect(box).not.toHaveAttribute("data-loading");
    expect(box.querySelector("svg")).toBeNull();
    fireEvent.error(box.querySelector("img")!);
    expect(box).toHaveAttribute("data-item-thumb", "icon");
    expect(box.querySelector("img")).toBeNull();
  });
  it("leaves out what an item has no value for", () => {
    draw(info([ad]));
    fireEvent.click(screen.getByRole("button", { name: /뷰티/ }));
    const dialog = screen.getByRole("dialog", { name: "뷰티" });
    expect(document.querySelector('[data-item-thumb="icon"]')).not.toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /립 밤/ }));
    expect(within(dialog).queryByRole("link")).toBeNull();
    expect(within(dialog).queryByText(/가격은 판매처/)).toBeNull();
    expect(dialog.querySelector("[data-creator-comment]")).toBeNull();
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
  it("holds the place of the list with two grey rows while the first read is out, and draws no pill yet", () => {
    const { container } = draw(null, "ko", true, true);
    expect(container.querySelector("[data-post-items-loading]")).not.toBeNull();
    expect(container.querySelectorAll("[data-post-items-loading] [data-row]").length).toBe(0);
    expect(container.querySelector("[data-post-items-overlay]")).toBeNull();
    expect(container.querySelector("[data-post-items-frame]")).not.toHaveAttribute("data-active");
    expect(screen.getByRole("heading", { name: "상세 정보" })).toBeInTheDocument();
  });
  it("draws nothing, not even a heading, for a post without items once the read is done or has failed", () => {
    const { container } = draw(null);
    expect(container.querySelector("[data-post-items-loading]")).toBeNull();
    expect(screen.queryByRole("heading", { name: "상세 정보" })).toBeNull();
  });
  it("shows only the place chip with the remaining count and opens the paged place group", () => {
    const { container } = draw(info([cafe, bakery]));
    const overlay = container.querySelector("[data-post-items-overlay]") as HTMLElement;
    const placeChip = within(overlay).getByRole("button", { name: "카페 엘리나 외 1곳" });
    expect(within(overlay).getAllByRole("button")).toEqual([placeChip]);
    fireEvent.click(placeChip);
    const dialog = screen.getByRole("dialog", { name: "간 곳 1/2" });
    expect(within(dialog).getByText("카페 엘리나")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "이전 장소" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "다음 장소" }));
    const second = screen.getByRole("dialog", { name: "간 곳 2/2" });
    expect(within(second).getByText("성수 베이커리")).toBeInTheDocument();
    expect(within(second).getByRole("button", { name: "다음 장소" })).toBeDisabled();
  });
  it("keeps the plain 간 곳 title and no pager for a single place", () => {
    draw(info([cafe]));
    fireEvent.click(screen.getByRole("button", { name: "카페 엘리나 · 성수동" }));
    const dialog = screen.getByRole("dialog", { name: "간 곳" });
    expect(within(dialog).queryByRole("button", { name: "다음 장소" })).toBeNull();
  });
  it("labels the creator's note and keeps its text as typed", () => {
    draw(info([jacket]));
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /벨티드 재킷/ }));
    expect(within(dialog).getByText("크리에이터 한마디")).toBeInTheDocument();
    expect(within(dialog).getByText("가을엔 이 재킷")).toBeInTheDocument();
  });
  it("cuts a place name to one line over the photo only when the row has no room left", () => {
    const css = readFileSync("features/post-items/ui/post-items.module.css", "utf8");
    expect(css).toMatch(/\.placeName\s*\{[^}]*text-overflow:\s*ellipsis[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.placePill\s*\{\s*flex:\s*0 1 auto;\s*min-width:\s*0;\s*max-width:\s*100%/);
    expect(css).toMatch(/\.overlay > :not\(\.placePill\)\s*\{\s*flex:\s*none/);
  });
  it("names every place in the 간 곳 row when there are several, without a region mixed in", () => {
    const { container } = draw(info([cafe, bakery]));
    const row = [...container.querySelectorAll("[data-post-items] li[data-row]")].map(item => item.textContent);
    expect(row).toEqual(["간 곳카페 엘리나성수 베이커리"]);
  });
  it("reads two items on a line each and counts the rest", () => {
    const { container } = draw(info([cafe, bakery, { ...cafe, id: "00000000-0000-4000-8000-000000000005", name: "서울숲" }, { ...cafe, id: "00000000-0000-4000-8000-000000000006", name: "한강" }]));
    expect(container.querySelector('[data-category="place"]')?.textContent).toBe("간 곳카페 엘리나성수 베이커리 외 2");
  });
  it("draws the Google map of the place in its card, in the reader's language, as one link to Google Maps whose address is left alone", () => {
    draw(info([{ ...cafe, address: null, lat: null, lng: null }]), "en");
    fireEvent.click(screen.getByRole("button", { name: "카페 엘리나 · 성수동" }));
    const map = document.querySelector("[data-place-map]") as HTMLElement;
    expect(map.querySelector("iframe")).toHaveAttribute("src", `https://www.google.com/maps?q=${encodeURIComponent("카페 엘리나 성수동")}&hl=en&output=embed`);
    const link = within(map).getByRole("link", { name: "View on Google Maps, 카페 엘리나" });
    expect(link).toHaveAttribute("href", `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("카페 엘리나 성수동")}`);
    expect(link.closest("[data-outbound-tracking]")).toHaveAttribute("data-outbound-tracking", "off");
  });
  it("takes a map that did not open away and leaves the name, the address and a text link to Google Maps", () => {
    vi.useFakeTimers();
    try {
      draw(info([cafe]));
      fireEvent.click(screen.getByRole("button", { name: "카페 엘리나 · 성수동" }));
      expect(screen.queryByRole("link", { name: /^Google 지도에서 보기$/ })).toBeNull();
      fireEvent.load(document.querySelector("iframe")!);
      act(() => { vi.advanceTimersByTime(5000); });
      expect(document.querySelector("iframe")).toBeNull();
      expect(screen.getByText("서울 성동구 성수이로 1")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Google 지도에서 보기/ })).toHaveAttribute("href", expect.stringContaining("https://www.google.com/maps/search/"));
    } finally { vi.useRealTimers(); }
  });
  it("keeps the map once Google's own page has opened its inner frame", () => {
    vi.useFakeTimers();
    try {
      draw(info([cafe]));
      fireEvent.click(screen.getByRole("button", { name: "카페 엘리나 · 성수동" }));
      Object.defineProperty(document.querySelector("iframe")!, "contentWindow", { value: { length: 1 } });
      act(() => { vi.advanceTimersByTime(20000); });
      expect(document.querySelector('[data-place-map="ready"]')).not.toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it("opens a place inside the right column instead of a sheet, and closes back to the list", async () => {
    const { container } = render(<PostItemsProvider info={info([jacket, cafe, bakery])} locale="ko" hasPhoto placeInRail><PostItemsSection sourceHref={null} placement="rail" /></PostItemsProvider>);
    fireEvent.click(screen.getByRole("button", { name: /간 곳/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const panel = screen.getByRole("region", { name: "간 곳 1/2" });
    expect(panel).toHaveFocus();
    fireEvent.click(within(panel).getByRole("button", { name: "다음 장소" }));
    expect(screen.getByRole("region", { name: "간 곳 2/2" })).toHaveTextContent("성수 베이커리");
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(container.querySelector("[data-place-panel]")).toBeNull();
    await vi.waitFor(() => expect(screen.getByRole("button", { name: /간 곳/ })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    expect(screen.getByRole("dialog", { name: "입은 것" })).toBeInTheDocument();
  });
  it("names the creator over the note when the page knows whose post it is", () => {
    render(<PostItemsProvider info={info([jacket])} locale="ko" hasPhoto creator={{ slug: "elina", name: "엘리나", image: "/e.webp" }}><PostItemsSection sourceHref={null} /></PostItemsProvider>);
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    fireEvent.click(screen.getByRole("button", { name: /벨티드 재킷/ }));
    expect(screen.getByText("엘리나의 한마디")).toBeInTheDocument();
  });
});

describe("counts over a photo of the 일상 list", () => {
  const drawCounts = (items: PublicItem[], locale: "ko" | "en" = "ko", first?: "fashion" | "beauty") => render(<PostItemsProvider info={info(items)} locale={locale} hasPhoto sheetItems><PostItemsCounts first={first} /></PostItemsProvider>);
  it("names each kind and how many, places first", () => {
    drawCounts([jacket, { ...jacket, id: "00000000-0000-4000-8000-000000000006" }, cafe]);
    expect(screen.getByRole("button", { name: "장소 1 · 패션 2" })).toHaveTextContent("장소 1 · 패션 2");
    cleanup();
    drawCounts([jacket, cafe], "en");
    expect(screen.getByRole("button", { name: "Place 1 · Fashion 1" })).toBeInTheDocument();
  });
  it("puts the kind being filtered by first and keeps the others", () => {
    drawCounts([cafe, ad, jacket], "ko", "beauty");
    expect(screen.getByRole("button", { name: "뷰티 1 · 장소 1 · 패션 1" })).toBeInTheDocument();
  });
  it("opens every item of a mixed post in one list, and a place from there on its card", () => {
    drawCounts([jacket, cafe]);
    fireEvent.click(screen.getByRole("button", { name: "장소 1 · 패션 1" }));
    const sheet = within(screen.getByRole("dialog", { name: "장소 1 · 패션 1" }));
    expect(sheet.getByText("벨티드 재킷")).toBeInTheDocument();
    fireEvent.click(sheet.getByText("카페 엘리나"));
    expect(document.querySelector("[data-place-card]")).not.toBeNull();
  });
  it("leads from a place card back to the list it was chosen from, where another item can be opened", () => {
    drawCounts([jacket, cafe, bakery]);
    fireEvent.click(screen.getByRole("button", { name: "장소 2 · 패션 1" }));
    const list = () => screen.getByRole("dialog", { name: "장소 2 · 패션 1" });
    fireEvent.click(within(list()).getByText("카페 엘리나"));
    expect(screen.getByRole("dialog", { name: /간 곳 1\/2$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "목록으로" })).toHaveFocus();
    // The row of the place last looked at gets the focus.
    fireEvent.click(screen.getByRole("button", { name: "다음 장소" }));
    fireEvent.click(screen.getByRole("button", { name: "목록으로" }));
    expect(document.querySelector("[data-place-card]")).toBeNull();
    expect(document.activeElement).toHaveAttribute("data-item-id", bakery.id);
    fireEvent.click(within(list()).getByText("벨티드 재킷"));
    fireEvent.click(screen.getByRole("button", { name: "목록으로" }));
    expect(within(list()).getByText("성수 베이커리")).toBeInTheDocument();
  });
  it("opens the place card at once when the post has only places", () => {
    drawCounts([cafe, bakery]);
    fireEvent.click(screen.getByRole("button", { name: "장소 2" }));
    expect(screen.getByRole("dialog", { name: "간 곳 1/2" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "목록으로" })).toBeNull();
  });
  it("folds the kinds that do not fit the card into one number, and still reads them all out", () => {
    const wide = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) { return (this.textContent ?? "").length * 10; });
    const card = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(130);
    drawCounts([cafe, jacket, ad, { ...ad, id: "00000000-0000-4000-8000-000000000007" }]);
    const tag = screen.getByRole("button", { name: "장소 1 · 패션 1 · 뷰티 2" });
    wide.mockRestore(); card.mockRestore();
    expect(tag).toHaveTextContent(/^장소 1 외 3$/);
  });
});

describe("일상 속 발견", () => {
  const latte: PublicItem = { ...base, id: "00000000-0000-4000-8000-000000000006", category: "food", name: "라떼", sortOrder: 5 };
  const discover = (value: PublicItems | null) => render(<PostItemsProvider info={value} locale="ko" hasPhoto={false} sheetItems>
    <PostItemsDiscovery creatorName="엘리나" />
  </PostItemsProvider>);
  const tiles = () => screen.getAllByRole("listitem").filter(item => item.hasAttribute("data-tile")).map(item => item.getAttribute("aria-label"));
  it("counts five kinds, lists only the ones the post has and marks every fact as kyaa AI's", () => {
    const { container } = discover(info([jacket, ad, latte]));
    expect(tiles()).toEqual(["간 곳 없음", "먹은 것 1", "바른 것 1", "입은 것 1", "체험한 것 없음"]);
    expect([...container.querySelectorAll("h3")].map(heading => heading.textContent)).toEqual(["먹은 것", "바른 것", "입은 것"]);
    expect(screen.getAllByText("KYAA AI 분석")).toHaveLength(3);
    expect(screen.queryByText("엘리나 확인")).toBeNull();
    expect(screen.getByText("광고")).toBeInTheDocument();
    expect(screen.getByText("정보 수정 12월 23일")).toBeInTheDocument();
  });
  it("names the creator only on an item the data marks as confirmed", () => {
    discover(info([{ ...jacket, verifiedByCreator: true }, latte]));
    // the item's own mark and the line under the list
    expect(screen.getAllByText("엘리나 확인")).toHaveLength(2);
    expect(screen.getAllByText("KYAA AI 분석")).toHaveLength(1);
  });
  it("draws nothing for a post without items", () => {
    const { container } = discover(null);
    expect(container.querySelector("section")).toBeNull();
  });
  it("opens an item as number n of the post's items and steps with the buttons and the arrow keys, stopping at the ends", () => {
    discover(info([jacket, ad, latte, cafe]));
    fireEvent.click(screen.getByRole("button", { name: /라떼/ }));
    const dialog = screen.getByRole("dialog", { name: "아이템" });
    const previous = () => within(dialog).getByRole("button", { name: "이전 아이템" }), next = () => within(dialog).getByRole("button", { name: "다음 아이템" });
    expect(within(dialog).getByText("1/3")).toBeInTheDocument();
    expect(previous()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(previous());
    expect(within(dialog).getByText("1/3")).toBeInTheDocument();
    fireEvent.click(next());
    expect(within(dialog).getByText("2/3")).toBeInTheDocument();
    expect(within(dialog).getByText("립 밤")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(within(dialog).getByText("3/3")).toBeInTheDocument();
    expect(next()).toHaveAttribute("aria-disabled", "true");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(within(dialog).getByText("2/3")).toBeInTheDocument();
  });
  it("hides the steps when the post has a single item", () => {
    discover(info([jacket]));
    fireEvent.click(screen.getByRole("button", { name: /벨티드 재킷/ }));
    expect(screen.queryByRole("button", { name: "다음 아이템" })).toBeNull();
  });
});

describe("the sheet outside 일상", () => {
  it("has no source mark and no stepping between items", () => {
    const second = { ...jacket, id: "00000000-0000-4000-8000-000000000008", name: "니트", sortOrder: 4 };
    render(<PostItemsProvider info={info([jacket, second])} locale="ko" hasPhoto><PostItemsSection sourceHref={null} /></PostItemsProvider>);
    fireEvent.click(screen.getByRole("button", { name: /입은 것/ }));
    fireEvent.click(screen.getByRole("button", { name: /벨티드 재킷/ }));
    const dialog = screen.getByRole("dialog", { name: "입은 것" });
    expect(within(dialog).queryByText("KYAA AI 분석")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "다음 아이템" })).toBeNull();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(within(dialog).getByText("벨티드 재킷")).toBeInTheDocument();
  });
});

describe("the shop link reward on 일상", () => {
  const shop = { ...jacket, id: "00000000-0000-4000-8000-000000000009", name: "코트", linkUrl: "https://shop.example/b", sortOrder: 4 };
  type Today = { claimed: string[]; remaining: number };
  const paid = { points: 5, capped: false, reason: null, replayed: false }, capped = { points: 0, capped: true, reason: "POINT_CAP", replayed: false };
  const answer = ({ claimed, remaining }: Today) => ({ kstDate: "2026-12-31", points: 5, dailyLimit: 10, remaining, claimed });
  /** GET answers are taken in order; once they run out every read fails, so what is on screen came from the click's own answer. */
  const open = (reads: (Today | Promise<Today>)[], clicks: (object | null | Error)[] = [], { signedIn = true, released = true } = {}) => {
    session.authenticated = signedIn;
    session.request.mockReset().mockImplementation(async (_url: string, input?: RequestInit) => {
      if (input?.method === "POST") { const next = clicks.shift(); if (next instanceof Error) throw next; return next ?? null; }
      const next = reads.shift();
      if (!next) throw new Error("offline");
      return answer(await next);
    });
    render(<AdRewardReleaseProvider enabled={released}><PostItemsProvider info={info([jacket, shop])} locale="ko" hasPhoto={false} sheetItems dailyBuy><PostItemsDiscovery creatorName="엘리나" /></PostItemsProvider></AdRewardReleaseProvider>);
    fireEvent.click(screen.getByRole("button", { name: /벨티드 재킷/ }));
    return within(screen.getByRole("dialog", { name: "아이템" }));
  };
  const calls = (method: "GET" | "POST") => session.request.mock.calls.filter(([, input]) => (input?.method ?? "GET") === method).length;
  /** The document tracker calls the follow-up of the click it recorded. */
  const buy = async (dialog: ReturnType<typeof open>) => {
    const recorded = (event: Event) => { event.preventDefault(); outboundFollowups.get(event)?.("00000000-0000-4000-8000-0000000000c1"); };
    document.addEventListener("click", recorded);
    await act(async () => { fireEvent.click(dialog.getByRole("link", { name: /구매처 보기/ })); });
    document.removeEventListener("click", recorded);
  };
  const next = (dialog: ReturnType<typeof open>) => fireEvent.click(dialog.getByRole("button", { name: "다음 아이템" }));
  const comeBack = () => act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  const slot = () => document.querySelector("[data-received-slot]");

  it("offers the points on the button, and shows an item already paid as received without reading again", async () => {
    const dialog = open([{ claimed: [shop.id], remaining: 9 }]);
    expect(await dialog.findByText("+5")).toBeInTheDocument();
    next(dialog);
    expect(dialog.getByRole("status")).toHaveTextContent("+5 받음");
    expect(session.request).toHaveBeenCalledTimes(1);
  });
  it("marks nothing once today's limit is used", async () => {
    const dialog = open([{ claimed: [], remaining: 0 }]);
    await act(async () => {});
    expect(dialog.queryByText("+5")).toBeNull();
  });
  it("takes the offer off the next item when this click used the day's last chance", async () => {
    const dialog = open([{ claimed: [], remaining: 1 }], [paid]);
    await dialog.findByText("+5");
    await buy(dialog);
    expect(dialog.getByRole("status")).toHaveTextContent("+5 받음");
    next(dialog);
    expect(dialog.queryByText("+5")).toBeNull();
    expect(dialog.queryByRole("status")).toBeNull();
  });
  it("keeps the offer on the next item while chances are left", async () => {
    const dialog = open([{ claimed: [], remaining: 2 }], [paid]);
    await dialog.findByText("+5");
    await buy(dialog);
    next(dialog);
    expect(dialog.getByText("+5")).toBeInTheDocument();
  });
  it("takes the offer off when the answer says the day's limit is used", async () => {
    const dialog = open([{ claimed: [], remaining: 1 }], [capped]);
    await dialog.findByText("+5");
    await buy(dialog);
    expect(dialog.queryByText("+5")).toBeNull();
    expect(dialog.queryByRole("status")).toBeNull();
  });
  it("counts a repeated click once", async () => {
    const dialog = open([{ claimed: [], remaining: 2 }], [paid, { ...paid, replayed: true }]);
    await dialog.findByText("+5");
    await buy(dialog);
    await buy(dialog);
    expect(dialog.getByRole("status")).toHaveTextContent("+5 받음");
    next(dialog);
    expect(dialog.getByText("+5")).toBeInTheDocument();
  });
  it("keeps the offer when the click was not paid, and reads today again when its answer is lost", async () => {
    const dialog = open([{ claimed: [], remaining: 3 }], [null]);
    await dialog.findByText("+5");
    await buy(dialog);
    expect(dialog.getByText("+5")).toBeInTheDocument();
    cleanup();
    const lost = open([{ claimed: [], remaining: 1 }, { claimed: [jacket.id], remaining: 0 }], [new Error("timeout")]);
    await lost.findByText("+5");
    await buy(lost);
    expect(lost.getByRole("status")).toHaveTextContent("+5 받음");
    next(lost);
    expect(lost.queryByText("+5")).toBeNull();
  });
  it("does not let a read that began before the click put the old count back", async () => {
    let late = (_: Today) => {};
    const dialog = open([{ claimed: [], remaining: 1 }, new Promise<Today>(resolve => { late = resolve; }), { claimed: [jacket.id], remaining: 0 }], [paid]);
    await dialog.findByText("+5");
    await comeBack();
    await buy(dialog);
    await act(async () => { late({ claimed: [], remaining: 1 }); });
    expect(dialog.getByRole("status")).toHaveTextContent("+5 받음");
    next(dialog);
    expect(dialog.queryByText("+5")).toBeNull();
  });
  it("counts a payment once when today's read shows it before the click's answer", async () => {
    let answerClick = (_: typeof paid) => {};
    const dialog = open([{ claimed: [], remaining: 2 }, { claimed: [jacket.id], remaining: 1 }], [new Promise<typeof paid>(resolve => { answerClick = resolve; })]);
    await dialog.findByText("+5");
    await buy(dialog);
    await comeBack();
    await act(async () => { answerClick(paid); });
    expect(calls("GET")).toBe(3);
    next(dialog);
    expect(dialog.getByText("+5")).toBeInTheDocument();
  });
  it("reads today again when the reader comes back to the page", async () => {
    const dialog = open([{ claimed: [jacket.id], remaining: 0 }, { claimed: [], remaining: 10 }]);
    await dialog.findByRole("status");
    await comeBack();
    expect(dialog.getByText("+5")).toBeInTheDocument();
    expect(dialog.queryByRole("status")).toBeNull();
  });
  it("keeps the received badge's line from the start, so the button does not move", async () => {
    const dialog = open([{ claimed: [], remaining: 1 }], [paid]);
    expect(slot()).toBeEmptyDOMElement();
    await dialog.findByText("+5");
    expect(slot()).toBeEmptyDOMElement();
    await buy(dialog);
    expect(slot()).toHaveTextContent("+5 받음");
  });
  it.each([["signed out", { signedIn: false }], ["the reward switched off", { released: false }]])("%s: no mark, no line and no read, and the click is still counted", async (_name, options) => {
    const dialog = open([{ claimed: [], remaining: 9 }], [{ ...paid, points: 0 }], options);
    await buy(dialog);
    await comeBack();
    expect(dialog.queryByText("+5")).toBeNull();
    expect(slot()).toBeNull();
    expect(calls("GET")).toBe(0);
    expect(calls("POST")).toBe(1);
  });
});
