import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/fan-ui/fan-action", () => ({
  FanAction: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => <button type="button" onClick={onClick}>{children}</button>,
}));
import { GoogleAnalytics } from "./google-analytics";
import { ANALYTICS_CONSENT_PREPAINT_SCRIPT, ANALYTICS_CONSENT_TTL_MS, openAnalyticsConsent, readAnalyticsConsent } from "./analytics-consent";
import { resetGa4ForTests, sendGa4Event } from "./ga4-client";

const scripts = () => document.querySelectorAll('script[src^="https://www.googletagmanager.com/"]');
const layer = () => (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
const pageViews = () => layer().filter(([kind, name]) => kind === "event" && name === "page_view");

beforeEach(() => {
  navigation.pathname = "/";
  window.localStorage.clear();
  document.cookie = "_ga=GA1.1.1; path=/";
  delete window.dataLayer;
  delete window.gtag;
  scripts().forEach((script) => script.remove());
  resetGa4ForTests();
});
afterEach(() => vi.useRealTimers());

describe("GoogleAnalytics", () => {
  it("renders and loads nothing without a measurement ID", () => {
    const view = render(<GoogleAnalytics measurementId="" />);
    expect(view.container).toBeEmptyDOMElement();
    expect(scripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });

  it("asks first and sends nothing before a choice or after a refusal", () => {
    render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(screen.getByRole("region", { name: "방문 통계 동의" })).toHaveTextContent("방문 통계에 Google 애널리틱스를 써도 될까요?");
    expect(screen.getByRole("link", { name: "개인정보처리방침" })).toHaveAttribute("href", "/privacy");
    expect(scripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
    sendGa4Event("share", { method: "copy", content_type: "post" });
    expect(window.dataLayer).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "거부" }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(scripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
    expect(JSON.parse(window.localStorage.getItem("kyaa.analytics-consent.v1")!)).toMatchObject({ choice: "denied" });
  });

  it("loads gtag once after consent with denied defaults; the first screen is sent by the tag from `set` values, later screens by hand", () => {
    const view = render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    fireEvent.click(screen.getByRole("button", { name: "허용" }));
    expect(scripts()).toHaveLength(1);
    expect(scripts()[0]).toHaveAttribute("src", "https://www.googletagmanager.com/gtag/js?id=G-WKSF9KP5QW");
    const entries = layer();
    expect(entries[0]).toEqual(["consent", "default", expect.objectContaining({ analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" })]);
    expect(entries[1]).toEqual(["consent", "update", { analytics_storage: "granted" }]);
    // The tag's own first page_view reads these, so they are set before `js`: no event of ours for the first screen.
    const kinds = entries.map(([kind]) => kind);
    expect(kinds.indexOf("set")).toBeGreaterThan(-1);
    expect(kinds.indexOf("set")).toBeLessThan(kinds.indexOf("js"));
    expect(entries[kinds.indexOf("set")][1]).toEqual({ page_location: "http://localhost:3000/", page_referrer: "", page_title: "home" });
    expect(entries.find(([kind]) => kind === "config")?.[2]).toEqual({ allow_google_signals: false, allow_ad_personalization_signals: false });
    expect(pageViews()).toHaveLength(0);
    view.rerender(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    window.history.replaceState(null, "", "/?tab=board&returnTo=%2Fmy");
    view.rerender(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(pageViews()).toHaveLength(0);
    navigation.pathname = "/passports/95800000-0000-4000-8000-000000000011";
    view.rerender(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    navigation.pathname = "/admin/traffic";
    view.rerender(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(pageViews()).toHaveLength(1);
    expect(pageViews()[0][2]).toEqual({ page_location: "http://localhost:3000/passports/:id", page_referrer: "", page_title: "passport" });
    expect(JSON.stringify(layer())).not.toMatch(/95800000|returnTo|tab=board/);
    expect(scripts()).toHaveLength(1);
    sendGa4Event("share", { method: "copy", content_type: "post", url: "https://kyaa.io/x" });
    sendGa4Event("share", { method: "copy", content_type: "post" });
    expect(layer().filter(([kind, name]) => kind === "event" && name === "share")).toEqual([["event", "share", { method: "copy", content_type: "post" }]]);
  });

  it("does not load gtag for a screen that is not measured, and starts on the first measured one", () => {
    window.localStorage.setItem("kyaa.analytics-consent.v1", JSON.stringify({ choice: "granted", at: Date.now() }));
    navigation.pathname = "/admin/traffic";
    const view = render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(scripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
    navigation.pathname = "/benefits";
    view.rerender(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(scripts()).toHaveLength(1);
    expect(layer().find(([kind]) => kind === "set")?.[1]).toMatchObject({ page_location: "http://localhost:3000/benefits" });
    expect(pageViews()).toHaveLength(0);
  });

  it("sends an external referrer with the first screen only", () => {
    Object.defineProperty(document, "referrer", { value: "https://www.google.com/search?q=kyaa", configurable: true });
    try {
      window.localStorage.setItem("kyaa.analytics-consent.v1", JSON.stringify({ choice: "granted", at: Date.now() }));
      const view = render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
      expect(layer().find(([kind]) => kind === "set")?.[1]).toMatchObject({ page_referrer: "https://www.google.com" });
      navigation.pathname = "/benefits";
      view.rerender(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
      expect(pageViews()).toEqual([["event", "page_view", { page_location: "http://localhost:3000/benefits", page_referrer: "", page_title: "other" }]]);
    } finally { delete (document as unknown as Record<string, unknown>).referrer; }
  });

  it("remembers a choice for a year and lets the visitor change it from the footer link", () => {
    window.localStorage.setItem("kyaa.analytics-consent.v1", JSON.stringify({ choice: "granted", at: Date.now() - 366 * 24 * 60 * 60_000 }));
    const expired = render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(screen.getByRole("region", { name: "방문 통계 동의" })).toBeInTheDocument();
    expect(scripts()).toHaveLength(0);
    expired.unmount();
    window.localStorage.setItem("kyaa.analytics-consent.v1", JSON.stringify({ choice: "granted", at: Date.now() }));
    render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(screen.queryByRole("region")).toBeNull();
    expect(pageViews()).toHaveLength(0);
    expect(layer().some(([kind]) => kind === "js")).toBe(true);
    act(() => openAnalyticsConsent());
    fireEvent.click(screen.getByRole("button", { name: "거부" }));
    expect(layer().at(-1)).toEqual(["consent", "update", { analytics_storage: "denied" }]);
    expect(document.cookie).not.toMatch(/_ga=/);
    // The tag would still send cookieless pings when the page is left; the stream is switched off until allowed again.
    expect((window as unknown as Record<string, unknown>)["ga-disable-G-WKSF9KP5QW"]).toBe(true);
    sendGa4Event("cheer");
    expect(layer().some(([kind, name]) => kind === "event" && name === "cheer")).toBe(false);
  });

  it("after a refusal and a new allow, gtag is not started again and the current screen goes out by hand", () => {
    window.localStorage.setItem("kyaa.analytics-consent.v1", JSON.stringify({ choice: "granted", at: Date.now() }));
    render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    act(() => openAnalyticsConsent());
    fireEvent.click(screen.getByRole("button", { name: "거부" }));
    act(() => openAnalyticsConsent());
    fireEvent.click(screen.getByRole("button", { name: "허용" }));
    expect((window as unknown as Record<string, unknown>)["ga-disable-G-WKSF9KP5QW"]).toBe(false);
    expect(scripts()).toHaveLength(1);
    expect(layer().filter(([kind]) => kind === "js")).toHaveLength(1);
    expect(layer().filter(([kind]) => kind === "config")).toHaveLength(1);
    expect(pageViews()).toEqual([["event", "page_view", { page_location: "http://localhost:3000/", page_referrer: "", page_title: "home" }]]);
  });

  it("sits right under the shared header, and takes the top only with no header or under a full-screen question scene", async () => {
    const root = document.documentElement.style;
    const bar = () => screen.getByRole("region", { name: "방문 통계 동의" });
    const under = () => root.getPropertyValue("--analytics-consent-under-header");
    const top = () => root.getPropertyValue("--analytics-consent-height");
    const view = render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect([bar().style.top, under(), top()]).toEqual(["0px", "", "0px"]);

    // The header arrives with the next screen; jsdom has no layout, so its box is given here.
    const header = document.createElement("header");
    header.setAttribute("data-fan-site-header", "");
    Object.defineProperty(header, "offsetHeight", { value: 68 });
    let bottom = 68;
    header.getBoundingClientRect = () => ({ bottom }) as DOMRect;
    await act(async () => { document.body.append(header); });
    expect([bar().style.top, under(), top()]).toEqual(["68px", "0px", ""]);
    expect(bar()).toHaveAttribute("data-under-header");

    // A header that scrolls away takes the bar up with it, and never off the screen.
    bottom = -300;
    fireEvent.scroll(window);
    expect(bar().style.top).toBe("0px");

    bottom = 68;
    const scene = document.createElement("div");
    scene.setAttribute("data-ask-step", "intro");
    await act(async () => { document.body.append(scene); });
    expect([bar().style.top, under(), top()]).toEqual(["0px", "", "0px"]);
    expect(bar()).not.toHaveAttribute("data-under-header");

    await act(async () => { scene.remove(); });
    expect(bar().style.top).toBe("68px");
    fireEvent.click(screen.getByRole("button", { name: "거부" }));
    expect([under(), top()]).toEqual(["", ""]);
    header.remove();
    view.unmount();
  });

  it("is already in the server HTML, marked only to hold its room until the stored choice is read", () => {
    const html = renderToString(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    const server = document.createElement("div");
    server.innerHTML = html;
    const bar = server.querySelector("section")!;
    expect(bar).toHaveAttribute("data-analytics-consent-reserve");
    // Popups wait for data-analytics-consent-bar, which only a bar known to be wanted carries.
    expect(bar).not.toHaveAttribute("data-analytics-consent-bar");
    expect(bar.querySelector("a")).toHaveAttribute("href", "/privacy");
    expect(Array.from(bar.querySelectorAll("button"), (button) => button.textContent)).toEqual(["거부", "허용"]);

    render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(screen.getByRole("region")).toHaveAttribute("data-analytics-consent-bar");
    expect(screen.getByRole("region")).not.toHaveAttribute("data-analytics-consent-reserve");
  });

  it("leaves staff screens out of the server HTML too", () => {
    navigation.pathname = "/admin/traffic";
    expect(renderToString(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />)).toBe("");
  });

  it("hides the server-drawn bar before paint for exactly the stored choices the app accepts", () => {
    const now = Date.now();
    const stored = [
      null, "", "not json", "null", JSON.stringify({ choice: "granted", at: now }), JSON.stringify({ choice: "denied", at: now }),
      JSON.stringify({ choice: "maybe", at: now }), JSON.stringify({ choice: "granted", at: String(now) }), JSON.stringify({ choice: "granted" }),
      JSON.stringify({ choice: "granted", at: now - ANALYTICS_CONSENT_TTL_MS - 60_000 }), JSON.stringify({ choice: "denied", at: now + 120_000 }),
    ];
    for (const value of stored) {
      window.localStorage.clear();
      if (value !== null) window.localStorage.setItem("kyaa.analytics-consent.v1", value);
      document.documentElement.removeAttribute("data-analytics-consent");
      new Function(ANALYTICS_CONSENT_PREPAINT_SCRIPT)();
      expect([value, document.documentElement.getAttribute("data-analytics-consent")]).toEqual([value, readAnalyticsConsent() ? "chosen" : null]);
    }
    document.documentElement.removeAttribute("data-analytics-consent");
  });

  it("does not put the bar on staff screens", () => {
    navigation.pathname = "/admin/traffic";
    render(<GoogleAnalytics measurementId="G-WKSF9KP5QW" />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});
