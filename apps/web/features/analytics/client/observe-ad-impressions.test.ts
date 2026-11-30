import { afterEach, expect, it, vi } from "vitest";
import { observeAdImpressions } from "./observe-ad-impressions";
import { recordProductEventV1 } from "./product-event-client";

vi.mock("./product-event-client", () => ({ recordProductEventV1: vi.fn().mockResolvedValue(true) }));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  sessionStorage.clear();
  document.body.replaceChildren();
});

it("requires a continuous second at half visibility and records once after a remount", async () => {
  vi.useFakeTimers();
  let notify!: (entries: Partial<IntersectionObserverEntry>[]) => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof notify) { notify = callback; }
    observe() {} disconnect() {} unobserve() {}
  });
  const id = "a002b205-c7ff-4bc9-b067-fb8d69e81be2";
  const node = document.createElement("div");
  const link = document.createElement("a");
  link.href = "https://beepio.cc/";
  node.append(link);
  node.dataset.adBanner = id;
  document.body.append(node);
  const start = () => { const observer = observeAdImpressions(document); observer.scan(); return observer; };
  const visibility = (ratio: number) => notify([{ target: node, isIntersecting: true, intersectionRatio: ratio }]);
  const first = start();
  visibility(0.5);
  await vi.advanceTimersByTimeAsync(999);
  visibility(0.49);
  await vi.advanceTimersByTimeAsync(1500);
  expect(recordProductEventV1).not.toHaveBeenCalled();
  visibility(0.5);
  await vi.advanceTimersByTimeAsync(1000);
  expect(recordProductEventV1).toHaveBeenCalledWith(expect.objectContaining({ properties: { adId: id, advertiser: "beepio" } }));
  first.stop();
  const second = start();
  visibility(1);
  await vi.advanceTimersByTimeAsync(1000);
  expect(recordProductEventV1).toHaveBeenCalledTimes(1);
  second.stop();
});

it("records every marked ad once per tab session, to an outside page or our own screen, and skips excluded and hidden ones", async () => {
  vi.useFakeTimers();
  let notify!: (entries: Partial<IntersectionObserverEntry>[]) => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof notify) { notify = callback; }
    observe() {} disconnect() {} unobserve() {}
  });
  const ids = [1, 2, 3, 4, 5, 6].map(n => `7f0c2b1a-1111-4222-8333-94445556667${n}`);
  document.body.innerHTML = [
    `<div data-ad-banner="${ids[0]}" data-ad-placement="home_below_board"><a href="https://shop.newbrand.com/x">a</a></div>`,
    `<a data-ad-banner="${ids[1]}" data-ad-placement="past_events_card" href="/pages/partners?locale=ko">b</a>`,
    `<a data-ad-banner="${ids[2]}" data-ad-advertiser="runmusic" data-ad-placement="past_events_video" href="https://www.instagram.com/reel/x/">c</a>`,
    `<div data-ad-banner="${ids[3]}"><a href="https://shop.example.com/checkout">sensitive</a></div>`,
    `<div data-outbound-tracking="off"><a data-ad-banner="${ids[4]}" href="https://shop.example.com/x">off</a></div>`,
    `<div aria-hidden="true"><a data-ad-banner="${ids[5]}" href="https://shop.example.com/x">hidden slide</a></div>`,
  ].join("");
  const observer = observeAdImpressions(document);
  observer.scan();
  notify([...document.querySelectorAll("[data-ad-banner]")].map(target => ({ target, isIntersecting: true, intersectionRatio: 1 })));
  await vi.advanceTimersByTimeAsync(1000);
  expect(vi.mocked(recordProductEventV1).mock.calls.map(([event]) => event.properties)).toEqual([
    { adId: ids[0], advertiser: "newbrand", adSlot: "home_below_board" },
    { adId: ids[1], advertiser: "kyaa", adSlot: "past_events_card" },
    { adId: ids[2], advertiser: "runmusic", adSlot: "past_events_video" },
  ]);
  observer.stop();
});

it("counts the next ad a carousel puts on the same element, and only after its own full second", async () => {
  vi.useFakeTimers();
  let notify!: (entries: Partial<IntersectionObserverEntry>[]) => void;
  const watched: Element[] = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof notify) { notify = callback; }
    observe(node: Element) { watched.push(node); } disconnect() {} unobserve() {}
  });
  const [first, next] = ["7f0c2b1a-1111-4222-8333-944455566681", "7f0c2b1a-1111-4222-8333-944455566682"];
  document.body.innerHTML = `<a data-ad-banner="${first}" href="https://shop.newbrand.com/x">ad</a>`;
  const link = document.querySelector("a")!;
  const observer = observeAdImpressions(document);
  const show = async (ms: number) => { notify([{ target: link, isIntersecting: true, intersectionRatio: 1 }]); await vi.advanceTimersByTimeAsync(ms); };
  observer.scan();
  await show(1000);
  link.setAttribute("data-ad-banner", next!);
  observer.scan();
  expect(watched).toEqual([link, link]);
  await show(999);
  expect(recordProductEventV1).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(vi.mocked(recordProductEventV1).mock.calls.map(([event]) => event.properties.adId)).toEqual([first, next]);
  observer.stop();
});
