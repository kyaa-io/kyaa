// @vitest-environment-options {"url":"https://kyaa.io/"}
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

const recorded = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const ga4 = vi.hoisted(() => vi.fn());
vi.mock("@/features/analytics/client/product-event-client", () => ({ recordProductEventV1: recorded }));
vi.mock("@/features/analytics/client/ga4-client", () => ({ sendGa4Event: ga4 }));

import { LandingBrowserDialog, markCarriedTouch } from "./landing-browser-dialog";

const iosX = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Twitter for iPhone";
const androidX = "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.102 Mobile Safari/537.36 TwitterAndroid";
const iosInstagram = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 350.0.2.15.84 (iPhone15,2; iOS 18_1; ko_KR; ko; scale=3.00; 1179x2556; 650522985)";
const iosSafari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const raffle = "/s/raffle?utm_source=x&utm_medium=paid&utm_campaign=raffle-1125&utm_content=ad01&invite=AB12CD&twclid=2-abc";

let assign: ReturnType<typeof vi.fn>;

function open(path: string, ua: string, keepStorage = false) {
  assign = vi.fn();
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn().mockReturnValue({ matches: false }) });
  window.history.replaceState(null, "", path);
  vi.stubGlobal("location", { ...window.location, href: new URL(path, "https://kyaa.io").href, assign });
  if (!keepStorage) window.sessionStorage.clear();
  render(<LandingBrowserDialog locale="en" />);
  act(() => { vi.advanceTimersByTime(0); });
}

const steps = () => recorded.mock.calls.map(([event]) => `${event.properties.app}:${event.properties.step}`);

describe("in-app browser strip", () => {
  beforeEach(() => { vi.useFakeTimers(); recorded.mockClear(); ga4.mockClear(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("does not move iPhone X by itself and offers Safari on a tap, keeping UTM, invite and the ad click id", () => {
    open(raffle, iosX);
    expect(assign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open in Safari" }));
    expect(assign).toHaveBeenCalledOnce();
    const target = String(assign.mock.calls[0]![0]);
    expect(target.startsWith("x-safari-https://kyaa.io/s/raffle?")).toBe(true);
    const query = new URL(target.replace("x-safari-https://", "https://")).searchParams;
    expect(Object.fromEntries(query)).toMatchObject({ utm_source: "x", utm_medium: "paid", utm_campaign: "raffle-1125", utm_content: "ad01", invite: "AB12CD", twclid: "2-abc", kyaa_browser: "x" });
    expect(ga4).toHaveBeenCalledWith("inapp_external_open", { app: "x", method: "safari" });
    expect(steps()).toEqual(["x:overlay", "x:attempt"]);
    // The raffle has its own copy-link row, so the strip does not repeat it.
    expect(screen.queryByRole("button", { name: "Copy address" })).toBeNull();
  });

  it("puts the first visit on the address and hand-off in an app's browser, so the app menu keeps it too", () => {
    document.cookie = "kyaa_carry=abc.1790000000; path=/";
    try {
      open("/s/raffle?ref=AB12", iosX);
      expect(new URL(window.location.href).searchParams.get("kyaa_t")).toBeNull(); // location is stubbed
      expect(markCarriedTouch("https://kyaa.io/chemi/tarot?locale=ko", true)).toBe("https://kyaa.io/chemi/tarot?locale=ko&kyaa_t=abc.1790000000");
      fireEvent.click(screen.getByRole("button", { name: "Open in Safari" }));
      expect(String(assign.mock.calls[0]![0])).toContain("kyaa_t=abc.1790000000");
    } finally { document.cookie = "kyaa_carry=; max-age=0; path=/"; }
  });

  it("takes the carried value off the address in the browser it arrives in, and never marks private or sign-in return pages", () => {
    document.cookie = "kyaa_carry=abc.1790000000; path=/";
    try {
      for (const path of ["/my/invitations", "/login?privy_oauth_code=c", "/auth?code=1&state=2", "/elina#top"]) {
        expect(markCarriedTouch(`https://kyaa.io${path}`, true)).toBeNull();
      }
    } finally { document.cookie = "kyaa_carry=; max-age=0; path=/"; }
    expect(markCarriedTouch("https://kyaa.io/s/raffle?utm_source=x&kyaa_t=abc.1", false)).toBe("https://kyaa.io/s/raffle?utm_source=x");
    expect(markCarriedTouch("https://kyaa.io/s/raffle", true)).toBeNull();
  });

  // The fan shell header paints a white face above itself (bottom: 100%), exactly where this strip sits. Found
  // 2026-11-29: the strip was in the page and clickable but nobody could see it, so the layer is pinned here.
  it("sits on a layer above the sticky header's white face", () => {
    const css = readFileSync(join(__dirname, "landing-browser-dialog.module.css"), "utf8");
    expect(css).toMatch(/\.strip \{ position: relative; z-index: var\(--z-bottom-nav\);/);
    const tokens = readFileSync(join(__dirname, "../app/globals.css"), "utf8");
    const layer = (name: string) => Number(new RegExp(`--z-${name}: (\\d+);`).exec(tokens)![1]);
    expect(layer("bottom-nav")).toBeGreaterThan(layer("sticky-header"));
    expect(readFileSync(join(__dirname, "fan-shell/fan-app-shell.module.css"), "utf8")).toMatch(/\.header \{ position: sticky; z-index: var\(--z-sticky-header\)/);
  });

  it("shows the app-menu steps when the app keeps the page after the tap", () => {
    open("/", iosX);
    expect(screen.queryByText(/Tap ···/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open in Safari" }));
    act(() => { vi.advanceTimersByTime(1500); });
    expect(screen.getByText("Tap ··· or Share, then open in your browser.")).toBeInTheDocument();
  });

  it("opens Android X in Chrome by itself once, and not again when Chrome is missing and the page comes back", () => {
    open("/login?returnTo=%2Fs%2Fraffle%3Fenter%3D1&utm_source=x", androidX);
    expect(assign).toHaveBeenCalledOnce();
    const target = String(assign.mock.calls[0]![0]);
    expect(target).toMatch(/^intent:\/\/kyaa\.io\/login\?returnTo=%2Fs%2Fraffle%3Fenter%3D1&utm_source=x&kyaa_browser=x#Intent;package=com\.android\.chrome;scheme=https;/);
    expect(decodeURIComponent(target.split("S.browser_fallback_url=")[1]!)).toBe("https://kyaa.io/login?returnTo=%2Fs%2Fraffle%3Fenter%3D1&utm_source=x&kyaa_browser=x;end");
    expect(ga4).toHaveBeenCalledWith("inapp_external_open", { app: "x", method: "intent" });
    cleanup();
    // browser_fallback_url reloads the same page with kyaa_browser=x: the login page owns the manual action.
    open("/login?returnTo=%2Fs%2Fraffle%3Fenter%3D1&utm_source=x&kyaa_browser=x", androidX, true);
    expect(assign).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Open in browser" })).toBeNull();
  });

  it("keeps Instagram's automatic hand-off", () => {
    open("/?utm_source=instagram", iosInstagram);
    expect(String(assign.mock.calls[0]![0])).toBe(`instagram://extbrowser/?url=${encodeURIComponent("https://kyaa.io/?utm_source=instagram&kyaa_browser=instagram")}`);
  });

  it("copies the address with the source mark on pages without their own copy row", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    open("/elina?utm_source=x", iosX);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy address" })); });
    expect(writeText).toHaveBeenCalledWith("https://kyaa.io/elina?utm_source=x&kyaa_browser=x");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("closes for the rest of the tab", () => {
    open("/", iosX);
    fireEvent.click(screen.getByRole("button", { name: "Continue here" }));
    expect(screen.queryByRole("button", { name: "Open in Safari" })).toBeNull();
    cleanup();
    open("/", iosX, true);
    expect(screen.queryByRole("button", { name: "Open in Safari" })).toBeNull();
  });

  it.each(["/my", "/admin", "/s/x", "/?token=abc", "/s/raffle#rules"])("stays off %s", (path) => {
    open(path, androidX);
    expect(assign).not.toHaveBeenCalled();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("records the arrival in the outside browser and drops the mark", () => {
    open("/s/raffle?invite=AB12CD&kyaa_browser=x", iosSafari);
    expect(steps()).toEqual(["x:arrival"]);
    expect(document.location.search).toBe("?invite=AB12CD");
    expect(screen.queryByRole("region")).toBeNull();
  });
});
