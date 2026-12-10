import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PAST_EVENT_AD_IDS, PAST_EVENT_KEYS, PAST_EVENT_NOTICES, PAST_EVENTS, SHOWCASE_SHORTS, SPONSOR_BRANDS } from "../domain";
import { pastEventDetail } from "../copy";
import { APP_LOCALES } from "@/i18n/locales";

const data = {
  events: PAST_EVENT_KEYS.map(key => ({ key, href: `/e/${key}`, status: key === "signup-raffle" ? "live" as const : "done" as const, count: { kind: "participants" as const, value: 58 } })),
  others: [],
};
vi.mock("@/features/groups/ui/use-group-resource", () => ({ useGroupResource: () => ({ data, error: null, retry: () => undefined }) }));
vi.mock("@/features/groups/goods-menu", () => ({ useGoodsMenu: () => true }));

const { PartnerStrip, PastEventsGrid } = await import("./past-events");
const { GoodsShorts, SponsorBrands } = await import("./goods-showcase");
const { PastEventFacts } = await import("./past-event-facts");

it("제보 196513: 지난 이벤트 카드는 실제 사진만 쓰고 진행 상태(완료·Live)를 단다", () => {
  const { container } = render(<PastEventsGrid locale="ko" />);
  const cards = [...container.querySelectorAll("[data-past-event]")];
  expect(cards).toHaveLength(PAST_EVENTS.length);
  for (const event of PAST_EVENTS) {
    const card = container.querySelector(`[data-past-event="${event.key}"]`) as HTMLElement;
    const sources = [...card.querySelectorAll("img")].map(img => img.getAttribute("src"));
    expect(sources).toEqual(event.images.map(image => image.src));
    expect(sources.join(" ")).not.toContain("/images/past-events/");
    // 신규 가입 래플만 Live, 나머지는 완료.
    expect(card.getAttribute("data-past-event-status")).toBe(event.key === "signup-raffle" ? "live" : "done");
    expect(within(card).getByText(event.key === "signup-raffle" ? "Live" : "완료")).toBeTruthy();
    expect(Boolean(within(card).queryByRole("link", { name: /바이럴 숏츠 보기/ }))).toBe(["runmusic", "kyaa-wave"].includes(event.key));
  }
  expect(container.querySelectorAll("[data-past-event-viral]")).toHaveLength(2);
});

it("제보 199410: 카드에는 대표 수 한 줄만 있고 경품·방식 상세와 나머지 수는 없다", () => {
  const { container } = render(<PastEventsGrid locale="ko" />);
  for (const event of PAST_EVENTS) {
    const card = container.querySelector(`[data-past-event="${event.key}"]`) as HTMLElement;
    expect(card.querySelectorAll("[data-event-metric]")).toHaveLength(1);
    expect(card.querySelector("[data-event-metric]")).toHaveAttribute("data-event-metric", "participants");
  }
  expect(container.textContent).not.toMatch(/스타벅스|안동참마요거트|로컬바이브|인스타|팔로우 · 리포스트/);
  // 인스타 수치가 화면에 없으면 그 기준일도 적지 않는다.
  expect(screen.queryByText(/인스타그램 .* 기준/)).toBeNull();
});

it("제보 199410: 같은 줄 카드는 다섯 행을 함께 써서 대표 수와 숏츠 링크가 같은 높이에 선다", () => {
  // 화면 측정(390·1440, 13개 언어)은 브라우저에서 하고, 여기서는 그 정렬을 만드는 규칙이 빠지지 않았는지만 본다.
  const css = readFileSync(join(process.cwd(), "features/past-events/ui/past-events.module.css"), "utf8");
  const rule = (selector: string) => css.split("\n").find(line => line.startsWith(`${selector} {`)) ?? "";
  for (const selector of [".item", ".card", ".main", ".panel"]) expect(rule(selector), selector).toContain("grid-template-rows: subgrid");
  expect(rule(".item")).toContain("grid-row: span 5");
  expect(rule(".viral")).toContain("grid-row: 5");
  expect(css).toMatch(/\.eventRail ul \{[^}]*grid-template-rows: repeat\(5, auto\)/);
});

it("제보 199410: 카드에서 뺀 경품·방식·수치는 카드가 여는 공지 화면에 선택 언어로 나온다", () => {
  const facts = (noticeSlug: string, locale: "ko" | "ru" = "ko") => {
    const { container, unmount } = render(<PastEventFacts locale={locale} noticeSlug={noticeSlug} />);
    const text = [...container.querySelectorAll("p")].map(line => line.textContent);
    unmount();
    return text;
  };
  // 공지 본문에 없던 세 가지: 로컬바이브 티켓·인스타 좋아요 수(RUN&MUSIC), 장소(kyaa wave), 인스타 좋아요 수(뱅크시).
  expect(facts("event-runmusic-winners")).toEqual(["스타벅스 1만원 89 · 안동참마요거트 15 · 티켓 로컬바이브", "당첨 104명 · 인스타 좋아요 14K", "인스타그램 2026.11.28 기준"]);
  // 참석 84명은 카드의 대표 수라 공지에 다시 적지 않는다.
  expect(facts("kyaa-wave-bloomingbit-1029")).toEqual(["서울 용산 Dragon Hill Lodge"]);
  expect(facts("event-elina-banksy")).toEqual(["관람권 60 · 비피오 케이스 10 · 스태츄 3", "인스타 좋아요 16K", "인스타그램 2026.11.28 기준"]);
  expect(facts("event-kyaa-wave-fanpage")).toEqual(["창하 커피챗 20 · 호텔 커피 10"]);
  expect(facts("kyaa-wave-bloomingbit-1029", "ru")[0]).toBe("Dragon Hill Lodge, Йонсан, Сеул");
  expect(facts("another-notice")).toEqual([]);
  // 상세 줄이나 공개 수치가 있는 행사는 공지가 있거나, 행사 화면이 그 내용을 직접 보여 주는 두 곳(`/s/raffle`, `/follow`)이다.
  for (const event of PAST_EVENTS) {
    const hasMore = APP_LOCALES.some(locale => pastEventDetail(locale, event.key)) || event.facts.length > 0;
    if (!hasMore || ["signup-raffle", "x-open"].includes(event.key)) continue;
    expect(PAST_EVENT_NOTICES[event.key].length, event.key).toBeGreaterThan(0);
    for (const slug of PAST_EVENT_NOTICES[event.key]) expect(facts(slug).length, slug).toBeGreaterThan(0);
  }
});

it("제보 196513·196554: 출연 숏츠·릴스는 광고 릴스와 지정된 행사 게시물을 실제 주소와 썸네일로 새 창에 잇는다", () => {
  const { container } = render(<GoodsShorts locale="ko" />);
  expect(screen.getByRole("region", { name: "출연 숏츠·릴스" })).toBeTruthy();
  for (const short of SHOWCASE_SHORTS) {
    const link = container.querySelector(`[data-showcase-short="${short.key}"]`) as HTMLAnchorElement;
    expect(link).toHaveAttribute("href", short.href);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(link).toHaveAttribute("data-outbound-placement", "content");
    expect(link.querySelector("img")).toHaveAttribute("src", short.image);
    expect(link.getAttribute("data-ad-banner")).toBe(short.ad?.id ?? null);
    expect(link.getAttribute("data-ad-placement")).toBe(short.ad ? "past_events_video" : null);
    expect(Boolean(within(link).queryByText("광고"))).toBe(Boolean(short.ad));
  }
  const banksy = container.querySelector('[data-showcase-short="elina-banksy"]');
  expect(banksy).toHaveAttribute("href", "https://www.instagram.com/p/Ddg0BMWky_q/?img_index=1");
  expect(banksy).not.toHaveAttribute("data-ad-banner");
  expect(SHOWCASE_SHORTS.map(short => short.href).every(href => /^https:\/\/www\.instagram\.com\//.test(href))).toBe(true);
});

it("제보 196513: 협찬 브랜드는 로고와 이름, 어떤 크리에이터와 한 일인지 한 줄을 보인다", () => {
  const { container } = render(<SponsorBrands locale="ko" />);
  expect(screen.getByRole("region", { name: "협찬 브랜드" })).toBeTruthy();
  for (const brand of SPONSOR_BRANDS) {
    const link = container.querySelector(`[data-sponsor-brand="${brand.key}"]`) as HTMLAnchorElement;
    expect(link.querySelector("img")).toHaveAttribute("src", brand.logo);
    expect(within(link).getByText(brand.name)).toBeTruthy();
    expect(link.getAttribute("href")).toContain(brand.href);
    if (brand.href.startsWith("https://")) expect(link).toHaveAttribute("target", "_blank");
  }
  expect(within(container.querySelector('[data-sponsor-brand="beepio"]') as HTMLElement).getByText("엘리나 이벤트 경품 협찬")).toBeTruthy();
  expect(within(container.querySelector('[data-sponsor-brand="runmusic"]') as HTMLElement).getByText("창하 출연 광고")).toBeTruthy();
  // 제보 197250: 홈 광고에 나온 칠사도 같은 줄에 있다. 한 줄은 홈 광고와 같은 브랜드 원문.
  const chillsa = container.querySelector('[data-sponsor-brand="chillsa"]') as HTMLAnchorElement;
  expect(chillsa).toHaveAttribute("href", "https://chillsa.co.kr/");
  expect(within(chillsa).getByText("깊게 쓰는 시그니처 볼캡")).toBeTruthy();
});

it("사용자 11/29: 브랜드 협업은 제목 없는 '광고·협업 문의' 한 줄 띠다", () => {
  render(<PartnerStrip locale="ko" />);
  const strip = screen.getByRole("link", { name: "광고·협업 문의" });
  expect(strip).toHaveAttribute("href", "/pages/partners?locale=ko");
  expect(strip.querySelector("img")).toBeNull();
  expect(strip).toHaveAttribute("data-ad-banner", PAST_EVENT_AD_IDS.inquiryStrip);
  expect(strip).toHaveAttribute("data-ad-placement", "past_events_partner");
});
