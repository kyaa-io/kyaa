import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { proxy } from "../../../proxy";
import { isCrawlerUserAgent } from "@/seo/bots";
import { CARRY_COOKIE, CARRY_PARAM } from "./carry-param";
import { FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE, decodeTouch } from "./first-touch";
import { signupTouches } from "./signup-first-touch";
import { signupSourceFields } from "./signup-source";

// One case per way a member's first touch used to get lost (ATTRIBUTION-GAP-1128).
const chrome = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const xApp = "Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 TwitterAndroid";
const instagram = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 350.0.2.15.84";
const kakao = "Mozilla/5.0 (Linux; Android 13; SM-G991N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0 Mobile Safari/537.36;KAKAOTALK 2410860";

type Jar = Map<string, string>;
/** One browser: keeps cookies between page requests, as the browser the visitor is in would. */
function visit(jar: Jar, address: string, userAgent: string, referer?: string) {
  const response = proxy(new NextRequest(new URL(address, "https://kyaa.io"), {
    headers: { "user-agent": userAgent, ...(referer ? { referer } : {}), ...(jar.size ? { cookie: cookieHeader(jar) } : {}) },
  }));
  for (const cookie of response.cookies.getAll()) jar.set(cookie.name, cookie.value);
  return response;
}
const cookieHeader = (jar: Jar) => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
/** The sign-in request that creates the member, from that browser. */
function signUp(jar: Jar, userAgent: string, referer?: string) {
  return signupTouches(new Headers({
    host: "kyaa.io", "user-agent": userAgent, ...(referer ? { referer } : {}), ...(jar.size ? { cookie: cookieHeader(jar) } : {}),
  }), new Date());
}
/** What the page does to an address that leaves an in-app browser. */
function carried(jar: Jar, address: string) {
  const url = new URL(address, "https://kyaa.io");
  url.searchParams.set(CARRY_PARAM, jar.get(CARRY_COOKIE)!);
  return url.href;
}

describe("ad click id value (ADS-AUTO-R1-1129)", () => {
  const value = "Cj0KCQiA_secret-click-1";

  it("travels from the visit cookie to the member's first touch, and nowhere that is shown or sent", () => {
    const jar: Jar = new Map();
    visit(jar, `/s/raffle?utm_source=google&utm_medium=cpc&utm_campaign=raffle-1125_ph&utm_content=ad-a&gclid=${value}`, chrome);
    const touches = signUp(jar, chrome);
    expect(touches.first).toMatchObject({ clk: "gclid", clkv: value, src: "google", cmp: "raffle-1125_ph", cnt: "ad-a" });
    // The event the sign-up writes (alert, reports, admin screens read it) never has the value.
    expect(touches.handoff).toMatchObject({ channel: "paid", utmContent: "ad-a" });
    expect(JSON.stringify(touches.handoff)).not.toContain(value);
  });

  it("keeps the value out of the hand-off address and the script-readable cookie of an in-app browser", () => {
    const jar: Jar = new Map();
    const response = visit(jar, `/s/raffle?utm_source=x&utm_medium=paid&utm_content=ad-x&twclid=twclid-value-1234`, xApp);
    expect(jar.get(CARRY_COOKIE)).toBeDefined();
    expect(decodeTouch(jar.get(CARRY_COOKIE)!.split(".")[0])).toMatchObject({ clk: "twclid", src: "x" });
    expect(decodeTouch(jar.get(CARRY_COOKIE)!.split(".")[0])?.clkv).toBeUndefined();
    expect(decodeTouch(response.cookies.get(FIRST_TOUCH_COOKIE)!.value)?.clkv).toBe("twclid-value-1234");
    // The next browser gets the original source, never the value.
    const other: Jar = new Map();
    visit(other, carried(jar, "/s/raffle"), chrome);
    expect(signUp(other, chrome).first).toMatchObject({ src: "x", via: "x" });
    expect(signUp(other, chrome).first.clkv).toBeUndefined();
  });
});

describe("every sign-up has a first touch", () => {
  it("keeps a KOL visit when the member leaves the X browser and signs up in Chrome", () => {
    const inX: Jar = new Map(), inChrome: Jar = new Map();
    visit(inX, "/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=alina&utm_content=kol-alina", xApp, "https://t.co/a");
    // The hand-off opens the sign-in address, which on its own says nothing.
    visit(inChrome, carried(inX, "/login?returnTo=%2Fs%2Fraffle%3Fenter%3D1"), chrome);
    const { first, handoff } = signUp(inChrome, chrome);
    expect(first).toMatchObject({ src: "x", med: "kol", cmp: "alina", rh: "t.co", lp: "/s/raffle", app: "browser", via: "x" });
    expect(handoff).toMatchObject({ channel: "kol", landing: "benefit", utmSource: "x", utmContent: "kol-alina", kol: "alina", referrerHost: "t.co", inApp: "x" });
  });

  it("keeps an ad click whose address had no tags, through the app's own open-in-browser menu", () => {
    const inX: Jar = new Map(), inChrome: Jar = new Map();
    visit(inX, "/s/raffle?twclid=2-abc", xApp);
    visit(inChrome, carried(inX, "/s/raffle"), chrome);
    expect(signUp(inChrome, chrome).handoff).toMatchObject({ channel: "paid", inApp: "x", landingPath: "/s/raffle" });
    expect(JSON.stringify(signUp(inChrome, chrome))).not.toContain("2-abc");
  });

  it("names the app when it is the only clue (no tags, no referrer, no cookie in the next browser)", () => {
    const inInstagram: Jar = new Map(), inSafari: Jar = new Map();
    visit(inInstagram, "/elina", instagram);
    expect(signUp(inInstagram, instagram).handoff).toMatchObject({ channel: "direct", inApp: "instagram", landing: "creator" });
    visit(inSafari, carried(inInstagram, "/elina"), chrome);
    expect(signUp(inSafari, chrome).handoff).toMatchObject({ channel: "direct", inApp: "instagram" });
  });

  it("credits the carried source when the other browser had only a direct visit before, and keeps that first visit", () => {
    const inX: Jar = new Map(), inChrome: Jar = new Map();
    visit(inChrome, "/", chrome);
    const earlier = inChrome.get(FIRST_TOUCH_COOKIE);
    visit(inX, "/s/raffle?utm_source=x&utm_medium=paid&utm_campaign=raffle-1125", xApp);
    visit(inChrome, carried(inX, "/login"), chrome);
    expect(inChrome.get(FIRST_TOUCH_COOKIE)).toBe(earlier);
    expect(signUp(inChrome, chrome).handoff).toMatchObject({ channel: "paid", utmSource: "x", inApp: "x" });
  });

  it("does not trust an address copied from an app browser more than an hour ago", () => {
    vi.useFakeTimers();
    try {
      const inX: Jar = new Map(), friend: Jar = new Map();
      visit(inX, "/s/raffle?utm_source=x&utm_medium=paid", xApp);
      const address = carried(inX, "/s/raffle");
      vi.advanceTimersByTime(61 * 60 * 1000);
      visit(friend, address, chrome);
      expect(signUp(friend, chrome).handoff).toMatchObject({ channel: "direct" });
      expect(signUp(friend, chrome).handoff).not.toHaveProperty("utmSource");
    } finally { vi.useRealTimers(); }
  });

  it("gives ordinary browsers no carry cookie", () => {
    const jar: Jar = new Map();
    visit(jar, "/", chrome);
    expect(jar.has(CARRY_COOKIE)).toBe(false);
  });

  it("keeps the first and latest visit through the Google sign-in round trip", () => {
    const jar: Jar = new Map();
    visit(jar, "/elina?utm_source=telegram&utm_medium=community", chrome);
    const before = [jar.get(FIRST_TOUCH_COOKIE), jar.get(LAST_TOUCH_COOKIE)];
    visit(jar, "/login?privy_oauth_code=c&privy_oauth_state=s&privy_oauth_provider=google", chrome, "https://accounts.google.com/");
    visit(jar, "/login", chrome, "https://auth.privy.io/");
    visit(jar, "/", chrome, "https://appleid.apple.com/");
    expect([jar.get(FIRST_TOUCH_COOKIE), jar.get(LAST_TOUCH_COOKIE)]).toEqual(before);
    expect(signUp(jar, chrome).handoff).toMatchObject({ channel: "community", utmSource: "telegram" });
  });

  it("does not call a sign-in provider the source of a first visit", () => {
    const jar: Jar = new Map();
    visit(jar, "/login", chrome, "https://accounts.google.com/");
    expect(signUp(jar, chrome).handoff).not.toHaveProperty("referrerHost");
  });

  it("records another site that sent the visitor without tags", () => {
    const jar: Jar = new Map();
    visit(jar, "/", chrome, "https://www.google.com/");
    expect(signUp(jar, chrome).handoff).toMatchObject({ channel: "search", referrerHost: "www.google.com", landing: "home" });
  });

  it("records a first visit that came from an AI answer, by referrer or by the utm_source the assistant adds", () => {
    const byReferrer: Jar = new Map();
    visit(byReferrer, "/elina", chrome, "https://chatgpt.com/");
    expect(signUp(byReferrer, chrome).handoff).toMatchObject({ channel: "ai", referrerHost: "chatgpt.com", landing: "creator" });
    const byTag: Jar = new Map();
    visit(byTag, "/guide?utm_source=chatgpt.com", chrome);
    expect(signUp(byTag, chrome).handoff).toMatchObject({ channel: "ai", utmSource: "chatgpt.com", landing: "fan_guide" });
  });

  it("never calls a tag with another medium direct", () => {
    const jar: Jar = new Map();
    visit(jar, "/?utm_source=qr&utm_medium=offline&utm_campaign=runmusic", chrome);
    expect(signUp(jar, chrome).handoff).toMatchObject({ channel: "referral", utmSource: "qr" });
  });

  it("builds the line from the sign-in request when cookies are blocked", () => {
    const { first, handoff } = signUp(new Map(), chrome, "https://kyaa.io/login?utm_source=x&utm_medium=kol&utm_campaign=luna");
    expect(first).toMatchObject({ src: "x", cmp: "luna", lp: "/login", why: "no_cookie" });
    expect(handoff).toMatchObject({ channel: "kol", utmSource: "x", kol: "luna" });
    expect(handoff).not.toHaveProperty("unknownReason");
  });

  it("says why it does not know when nothing at all is there", () => {
    const { first, handoff } = signUp(new Map(), chrome);
    expect(first).toMatchObject({ app: "browser", why: "no_cookie" });
    expect(first).not.toHaveProperty("lp");
    expect(handoff).toMatchObject({ channel: "direct", landing: "other", unknownReason: "no_cookie" });
    expect(signUp(new Map([[FIRST_TOUCH_COOKIE, "broken"]]), chrome).handoff.unknownReason).toBe("cookie_unreadable");
    // Another site's address on the sign-in request is not ours to read.
    expect(signUp(new Map(), chrome, "https://evil.example/?utm_source=spoof").handoff).not.toHaveProperty("utmSource");
  });

  it("names the app of a cookie-less sign-up from an in-app browser", () => {
    const { handoff } = signUp(new Map(), instagram);
    expect(handoff).toMatchObject({ channel: "direct", inApp: "instagram" });
    expect(handoff).not.toHaveProperty("unknownReason");
  });

  it("sends the database at most 20 flat values", () => {
    const jar: Jar = new Map();
    visit(jar, "/s/raffle?utm_source=x&utm_medium=kol&utm_campaign=alina&utm_content=kol-alina&utm_term=t&twclid=1&ref=ABC&kyaa_browser=x", xApp, "https://t.co/a");
    const { handoff } = signUp(jar, xApp);
    expect(Object.keys(handoff).length).toBeLessThanOrEqual(18);
    expect(Object.values(handoff).every((value) => typeof value === "string")).toBe(true);
    expect(signupSourceFields.safeParse({ landingPath: handoff.landingPath }).success).toBe(true);
    expect(decodeTouch(jar.get(FIRST_TOUCH_COOKIE))).not.toBeNull();
  });

  it("counts KakaoTalk's browser as a person and its preview fetcher as a crawler", () => {
    const jar: Jar = new Map();
    visit(jar, "/s/raffle?utm_source=kakao&utm_medium=community", kakao);
    expect(signUp(jar, kakao).handoff).toMatchObject({ utmSource: "kakao", inApp: "kakao" });
    expect(isCrawlerUserAgent(kakao)).toBe(false);
    expect(isCrawlerUserAgent("facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984")).toBe(true);
    expect(isCrawlerUserAgent("kakaotalk-scrap/1.0")).toBe(true);
    expect(isCrawlerUserAgent("Twitterbot/1.0")).toBe(true);
  });
});
