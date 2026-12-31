// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { outboundFollowups } from "./record-link-click";
import { trackOutboundLinks } from "./outbound-link-tracker";
import { recordProductEventV1 } from "./product-event-client";

vi.mock("./product-event-client", () => ({ recordProductEventV1: vi.fn().mockResolvedValue(true) }));
const stop: Array<() => void> = [];
afterEach(() => { stop.splice(0).forEach(cleanup => cleanup()); document.body.innerHTML = ""; vi.clearAllMocks(); });
function start(path = "/runmusic") { stop.push(trackOutboundLinks(document, path)); }
function setup() {
  document.body.innerHTML = '<main><section data-outbound-campaign="runmusic" data-outbound-placement="fanpage_hero"><a href="https://tickets.example/entry?q=a%20b#seat" data-outbound-kind="ticket"><span>Book</span></a></section></main><footer><a href="https://social.example/profile">Social</a></footer>';
  return document.querySelector("a")!;
}

describe("global outbound tracking", () => {
  it("shares only the event ID with a daily item and skips excluded links", () => {
    const anchor = setup(); start("/daily");
    const follow = vi.fn();
    anchor.addEventListener("click", event => outboundFollowups.set(event, follow));
    anchor.click();
    expect(follow).toHaveBeenCalledTimes(1);
    expect(recordProductEventV1).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: `outbound:${follow.mock.calls[0]![0]}` }));
    anchor.dataset.outboundTracking = "off";
    anchor.click();
    expect(follow).toHaveBeenCalledTimes(1);
    expect(recordProductEventV1).toHaveBeenCalledTimes(1);
  });
  it("decorates anchors, preserves ordinary navigation, and records one event for keyboard click or middle click", () => {
    const anchor = setup(); start();
    expect(anchor.href).toContain("q=a%20b&utm_source=kyaa");
    expect(anchor.href).toContain("utm_campaign=runmusic");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, detail: 0 });
    anchor.querySelector("span")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    expect(recordProductEventV1).toHaveBeenCalledTimes(1);
    anchor.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, button: 1 }));
    anchor.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, button: 2 }));
    expect(recordProductEventV1).toHaveBeenCalledTimes(2);
    expect(recordProductEventV1).toHaveBeenCalledWith(expect.objectContaining({ eventName: "outbound_link_click", source: "web.outbound", properties: { campaign: "runmusic", placement: "fanpage_hero", linkKind: "ticket", destinationHost: "tickets.example" } }));
    expect(JSON.stringify(vi.mocked(recordProductEventV1).mock.calls)).not.toMatch(/q=|#seat|https:|Book/);
  });
  it("decorates inserted and changed links and restores only owned changes on SPA cleanup", async () => {
    const anchor = setup(); start();
    const dynamic = document.createElement("a"); dynamic.href = "https://other.example/?utm_source=partner"; document.body.append(dynamic);
    await waitFor(() => expect(dynamic.href).toContain("utm_campaign=runmusic"));
    anchor.setAttribute("href", "https://changed.example/path");
    await waitFor(() => expect(anchor.href).toContain("utm_source=kyaa"));
    stop.pop()!();
    expect(anchor.getAttribute("href")).toBe("https://changed.example/path");
    expect(dynamic.getAttribute("href")).toBe("https://other.example/?utm_source=partner");
    start("/pages/groups");
    expect(anchor.href).toContain("utm_campaign=groups");
    expect(anchor.href).not.toContain("utm_campaign=runmusic");
  });
  it("skips opt-out, downloads, canceled actions and admin pages", async () => {
    const anchor = setup(); anchor.dataset.outboundTracking = "off"; start();
    expect(anchor.href).not.toContain("utm_");
    anchor.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(recordProductEventV1).not.toHaveBeenCalled();
    delete anchor.dataset.outboundTracking; anchor.setAttribute("download", "ticket");
    await waitFor(() => expect(anchor.href).not.toContain("utm_"));
    stop.pop()!(); start("/admin");
    expect(document.querySelector("footer a")?.getAttribute("href")).toBe("https://social.example/profile");
    stop.pop()!(); anchor.removeAttribute("download"); start();
    anchor.addEventListener("click", event => event.preventDefault(), { once: true });
    anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(recordProductEventV1).not.toHaveBeenCalled();
  });
  it("continues navigation when analytics fails synchronously", () => {
    const anchor = setup(); start(); vi.mocked(recordProductEventV1).mockImplementationOnce(() => { throw new Error("storage blocked"); });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    expect(() => anchor.dispatchEvent(click)).not.toThrow();
    expect(click.defaultPrevented).toBe(false);
  });
});

describe("ad clicks", () => {
  const id = "7f0c2b1a-1111-4222-8333-944455566677";
  const clicks = () => vi.mocked(recordProductEventV1).mock.calls.map(([event]) => event).filter(event => event.eventName === "outbound_link_click");
  it("adds the id, advertiser and slot to the click of any marked banner, also one nobody registered", () => {
    document.body.innerHTML = `<div data-ad-banner="${id}" data-ad-placement="home_below_board"><a href="https://www.newbrand.co.kr/go/kyaa?ref=1"><span>See</span></a></div>`;
    start("/");
    document.querySelector("span")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(clicks()).toHaveLength(1);
    expect(clicks()[0]!.properties).toEqual({ destinationHost: "www.newbrand.co.kr", campaign: "home", placement: "content", linkKind: "external",
      adId: id, advertiser: "newbrand", adSlot: "home_below_board" });
    // The advertiser's address stays byte for byte; only the missing UTM values are appended.
    expect(document.querySelector("a")!.getAttribute("href")).toBe("https://www.newbrand.co.kr/go/kyaa?ref=1&utm_source=kyaa&utm_medium=referral&utm_campaign=home&utm_content=content.external");
  });
  it("keeps the advertiser name of a banner with report history, on the marked link itself", () => {
    document.body.innerHTML = '<a data-ad-banner="4d095adc-f28d-48d7-96de-14482080363e" data-ad-placement="home_hero" href="https://localvibehub.com/go/kyaa-2026-11-25">Ad</a>';
    start("/");
    document.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(clicks()[0]!.properties).toMatchObject({ advertiser: "localvibe", adSlot: "home_hero" });
  });
  it("counts an ad to our own screen once, although the router cancels the browser navigation", () => {
    document.body.innerHTML = `<div data-ad-banner="a14add42-75f4-4483-a0d0-1fd24a87ee71" data-ad-placement="groups_sidebar"><a href="/notices/video?locale=ko">Video</a></div><a href="/events">Plain</a>`;
    start("/pages/groups");
    const [ad, plain] = document.querySelectorAll("a");
    ad!.addEventListener("click", event => event.preventDefault());
    ad!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(clicks()).toHaveLength(1);
    expect(clicks()[0]!.properties).toEqual({ destinationHost: "kyaa.io", campaign: "groups", placement: "content", linkKind: "website",
      adId: "a14add42-75f4-4483-a0d0-1fd24a87ee71", advertiser: "kyaa", adSlot: "groups_sidebar" });
    ad!.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, button: 1 }));
    ad!.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, button: 2 }));
    plain!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(clicks()).toHaveLength(2);
    expect(ad!.getAttribute("href")).toBe("/notices/video?locale=ko");
    // Counting never cancels the navigation itself.
    document.body.innerHTML = `<a data-ad-banner="a14add42-75f4-4483-a0d0-1fd24a87ee71" href="/events">Ad</a>`;
    const untouched = new MouseEvent("click", { bubbles: true, cancelable: true });
    document.querySelector("a")!.dispatchEvent(untouched);
    expect(untouched.defaultPrevented).toBe(false);
    expect(clicks()).toHaveLength(3);
  });
  it("does not count a click that was canceled before it reached the link, such as the end of a swipe", () => {
    document.body.innerHTML = `<div data-ad-banner="${id}"><a href="/events">Ad</a></div>`;
    const swipe = (event: Event) => event.preventDefault();
    document.addEventListener("click", swipe, true);
    start("/");
    document.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    document.removeEventListener("click", swipe, true);
    expect(clicks()).toHaveLength(0);
  });
});
