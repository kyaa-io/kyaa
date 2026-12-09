// @vitest-environment jsdom
// 지난 이벤트의 광고 두 자리('#광고' 숏츠 줄, 광고·협업 문의 띠)를 실제 화면 부품 + 실제 공통 추적기로 눌러 본다.
import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { trackOutboundLinks } from "@/features/analytics/client/outbound-link-tracker";
import { recordProductEventV1 } from "@/features/analytics/client/product-event-client";
import { clientProductEventV1Schema } from "@/features/analytics/domain/product-event";
import { PAST_EVENT_AD_IDS, PAST_EVENT_KEYS } from "../domain";

const data = { events: PAST_EVENT_KEYS.map(key => ({ key, href: `/e/${key}`, status: "done" as const, count: null })), others: [] };
vi.mock("@/features/groups/ui/use-group-resource", () => ({ useGroupResource: () => ({ data, error: null, retry: () => undefined }) }));
vi.mock("@/features/analytics/client/product-event-client", () => ({ recordProductEventV1: vi.fn().mockResolvedValue(true) }));

const { PartnerStrip, PastEventsGrid } = await import("./past-events");
const { GoodsShorts } = await import("./goods-showcase");

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); sessionStorage.clear(); });

const sent = () => vi.mocked(recordProductEventV1).mock.calls.map(([event]) => event);
const valid = (event: ReturnType<typeof sent>[number]) => clientProductEventV1Schema.safeParse({
  ...event, schemaVersion: 1, anonymousSessionId: "anonymous-session-0001", occurredAt: "2026-11-30T00:00:00.000Z",
}).success;

it("'#광고' 숏츠 줄과 문의 띠는 1초 보이면 노출 1번, 누르면 광고 속성이 붙은 클릭 1번을 보낸다", async () => {
  vi.useFakeTimers();
  // 화면의 다른 부품도 IntersectionObserver 를 쓰므로, 관찰자마다 따로 두고 광고 칸을 보는 관찰자만 부른다.
  const observers: { nodes: Set<Element>; callback: IntersectionObserverCallback }[] = [];
  vi.stubGlobal("IntersectionObserver", class {
    private own: { nodes: Set<Element>; callback: IntersectionObserverCallback };
    constructor(callback: IntersectionObserverCallback) { this.own = { nodes: new Set(), callback }; observers.push(this.own); }
    observe(node: Element) { this.own.nodes.add(node); }
    unobserve(node: Element) { this.own.nodes.delete(node); }
    disconnect() { this.own.nodes.clear(); }
  });
  render(<><PastEventsGrid locale="ko" /><GoodsShorts locale="ko" /><PartnerStrip locale="ko" /></>);
  const stop = trackOutboundLinks(document, "/benefits");
  const video = document.querySelector<HTMLAnchorElement>(`[data-ad-banner="${PAST_EVENT_AD_IDS.runmusicVideo}"]`)!;
  const strip = document.querySelector<HTMLAnchorElement>(`[data-ad-banner="${PAST_EVENT_AD_IDS.inquiryStrip}"]`)!;
  const showcase = document.querySelector("[data-showcase-short=changha-runmusic]")!;
  const adObserver = observers.find(observer => observer.nodes.size > 0 && [...observer.nodes].every(node => node.hasAttribute("data-ad-banner")))!;
  expect([...adObserver.nodes]).toEqual([video, showcase, strip]);
  adObserver.callback([video, strip].map(target => ({ target, isIntersecting: true, intersectionRatio: 0.6 }) as unknown as IntersectionObserverEntry), {} as IntersectionObserver);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  const videoAd = { adId: PAST_EVENT_AD_IDS.runmusicVideo, advertiser: "runmusic", adSlot: "past_events_video" };
  const stripAd = { adId: PAST_EVENT_AD_IDS.inquiryStrip, advertiser: "kyaa", adSlot: "past_events_partner" };
  expect(sent().map(event => [event.eventName, event.properties])).toEqual([["ad_impression", videoAd], ["ad_impression", stripAd]]);
  expect(sent().every(valid)).toBe(true);

  vi.mocked(recordProductEventV1).mockClear();
  // jsdom 은 화면 이동을 하지 않는다. 추적기가 끝난 뒤(window)에서 기본 이동만 막는다.
  const stay = (event: Event) => event.preventDefault();
  window.addEventListener("click", stay);
  video.click();
  strip.click();
  window.removeEventListener("click", stay);
  expect(sent().map(event => [event.eventName, event.properties])).toEqual([
    ["outbound_link_click", { destinationHost: "www.instagram.com", campaign: expect.any(String), placement: "content", linkKind: "social", ...videoAd }],
    ["outbound_link_click", { destinationHost: "kyaa.io", campaign: expect.any(String), placement: "content", linkKind: "website", ...stripAd }],
  ].map(([name, properties]) => [name, expect.objectContaining(properties as object)]));
  expect(sent().every(valid)).toBe(true);
  // 광고주 원문 주소는 그대로 두고 없는 UTM 만 덧붙인다.
  expect(video.href.startsWith("https://www.instagram.com/reel/DebwTL8JOgz/?utm_source=kyaa")).toBe(true);
  stop();
});
