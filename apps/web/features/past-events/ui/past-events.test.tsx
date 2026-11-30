import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PAST_EVENT_AD_IDS, PAST_EVENT_KEYS, PAST_EVENTS } from "../domain";

const data = {
  events: PAST_EVENT_KEYS.map(key => ({ key, href: `/e/${key}`, count: { kind: "participants" as const, value: 58 } })),
  others: [],
};
vi.mock("@/features/groups/ui/use-group-resource", () => ({ useGroupResource: () => ({ data, error: null, retry: () => undefined }) }));
vi.mock("@/features/groups/goods-menu", () => ({ useGoodsMenu: () => true }));

const { PartnerStrip, PastEventsGrid } = await import("./past-events");

it("사용자 11/29: 지난 이벤트 카드는 실제 사진만 쓰고, 숏츠가 있는 행사에만 '바이럴 숏츠 보기'를 붙인다", () => {
  const { container } = render(<PastEventsGrid locale="ko" />);
  const cards = [...container.querySelectorAll("[data-past-event]")];
  expect(cards).toHaveLength(PAST_EVENTS.length);
  for (const event of PAST_EVENTS) {
    const card = container.querySelector(`[data-past-event="${event.key}"]`) as HTMLElement;
    const sources = [...card.querySelectorAll("img")].map(img => img.getAttribute("src"));
    expect(sources).toEqual(event.images.map(image => image.src));
    expect(sources.join(" ")).not.toContain("/images/past-events/");
    const viral = within(card).queryByRole("link", { name: /바이럴 숏츠 보기/ });
    expect(Boolean(viral)).toBe(Boolean(event.viral));
    if (event.viral) {
      expect(viral).toHaveAttribute("href", event.viral.href);
      expect(viral).toHaveAttribute("target", "_blank");
      expect(viral).toHaveAttribute("rel", expect.stringContaining("noopener"));
      expect(viral).toHaveAttribute("data-outbound-placement", "content");
      expect(Boolean(within(card).queryByText("광고"))).toBe(Boolean(event.viral.ad));
      // '#광고' 숏츠만 광고 노출·클릭을 센다.
      expect(viral!.getAttribute("data-ad-banner")).toBe(event.viral.ad?.id ?? null);
      expect(viral!.getAttribute("data-ad-advertiser")).toBe(event.viral.ad?.advertiser ?? null);
      expect(viral!.getAttribute("data-ad-placement")).toBe(event.viral.ad ? "past_events_video" : null);
    }
  }
  expect(container.querySelectorAll("[data-past-event-viral]")).toHaveLength(3);
  expect(container.querySelector("[data-past-event='kyaa-wave-fanpage'] [data-past-event-viral]")).toBeNull();
});

it("사용자 11/29: 브랜드 협업은 제목 없는 '광고·협업 문의' 한 줄 띠다", () => {
  render(<PartnerStrip locale="ko" />);
  const strip = screen.getByRole("link", { name: "광고·협업 문의" });
  expect(strip).toHaveAttribute("href", "/pages/partners?locale=ko");
  expect(strip.querySelector("img")).toBeNull();
  expect(strip).toHaveAttribute("data-ad-banner", PAST_EVENT_AD_IDS.inquiryStrip);
  expect(strip).toHaveAttribute("data-ad-placement", "past_events_partner");
});
