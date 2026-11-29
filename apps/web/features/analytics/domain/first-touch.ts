import { z } from "zod";
import { SITE_URL } from "@/lib/site-url";
import { inAppBrowserKind } from "@/components/login-browser-policy";
import { utmTagValue } from "./utm-tag";
import { CARRY_PARAM, CARRY_TTL_SECONDS } from "./carry-param";

/**
 * The way a visitor reached kyaa, read by the server from the first page request (no auth SDK, no script).
 * Kept in two first-party cookies for 90 days: the first visit, and the latest visit that came from outside.
 * Signup copies both onto the new member. No IP and no raw user agent: only the in-app browser kind.
 */
export const FIRST_TOUCH_COOKIE = "kyaa_ft";
export const LAST_TOUCH_COOKIE = "kyaa_lt";
export const TOUCH_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

const CLICK_ID_VALUE = /^[A-Za-z0-9_.~-]{8,200}$/;
const token = z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/);
const appKind = z.enum(["x", "instagram", "threads", "kakao", "facebook", "line", "tiktok", "telegram", "webview", "browser"]);
export const touchSchema = z.object({
  src: token.optional(),
  med: token.optional(),
  cmp: token.optional(),
  cnt: token.optional(),
  trm: token.optional(),
  /** Which ad click id was on the address. */
  clk: z.enum(["gclid", "twclid", "fbclid", "ttclid", "msclkid"]).optional(),
  /**
   * The id's value for gclid, twclid and fbclid, kept only in the http-only visit cookies and the member's first-touch
   * row (service role reads it, 90 days like the cookie). Never in an address, the script-readable carry cookie,
   * an event property or anything sent to another site.
   */
  clkv: z.string().regex(CLICK_ID_VALUE).optional(),
  /** Invite code (?ref= or the raffle's ?invite=). */
  ref: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).optional(),
  /** Referring site's host name, when it was another site. */
  rh: z.string().regex(/^[a-z0-9.-]{1,100}$/).optional(),
  /** The app whose built-in browser opened this page. */
  app: appKind,
  /** The app the visitor left for this browser (the ?kyaa_browser= our hand-off adds). */
  via: appKind.optional(),
  /** Landing path with id-like segments hidden. Missing only when the server never saw a page address. */
  lp: z.string().regex(/^\/[a-z0-9_/:-]{0,80}$/).optional(),
  /** Set when sign-up had no usable first-visit cookie and the server built this from the sign-in request. */
  why: z.enum(["no_cookie", "cookie_unreadable"]).optional(),
  at: z.iso.datetime(),
}).strict();
export type Touch = z.infer<typeof touchSchema>;

const SITE_HOST = new URL(SITE_URL).hostname;
const CLICK_IDS = ["gclid", "twclid", "fbclid", "ttclid", "msclkid"] as const;
/** The click ids ad platforms take back for conversion reports. The other two keep only their kind. */
const KEPT_CLICK_IDS: ReadonlySet<string> = new Set(["gclid", "twclid", "fbclid"]);
// Coming back from a sign-in provider is not a new visit from outside.
const SIGN_IN_HOST = /^(?:accounts\.google\.[a-z.]+|accounts\.youtube\.com|appleid\.apple\.com|(?:kauth|accounts)\.kakao\.com|(?:[a-z0-9-]+\.)*(?:privy\.io|amazoncognito\.com))$/;
const isSignInReturn = (params: URLSearchParams) =>
  (params.has("code") && params.has("state")) || [...params.keys()].some((key) => key.startsWith("privy_oauth_"));

function tokenValue(value: string | null): string | undefined {
  return token.safeParse(value?.trim().toLowerCase()).data;
}

/** `/elina`, `/s/raffle` stay; ids, tokens and anything deeper than two segments become `:id` or are dropped. */
export function landingPathPattern(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean).slice(0, 2);
  return `/${segments.map((segment) => /^[a-z][a-z0-9_-]{0,23}$/.test(segment) && !/\d{4,}/.test(segment) ? segment : ":id").join("/")}`;
}

function referrerHost(referer: string | null, siteHost: string): string | undefined {
  if (!referer) return undefined;
  try {
    const host = new URL(referer).hostname.toLowerCase().replace(/\.$/, "");
    const site = siteHost.toLowerCase().replace(/^www\./, "");
    if (host === SITE_HOST || host.endsWith(`.${SITE_HOST}`) || host === site || host.endsWith(`.${site}`)
      || SIGN_IN_HOST.test(host)) {
      return undefined;
    }
    return touchSchema.shape.rh.safeParse(host).data;
  } catch {
    return undefined;
  }
}

export function captureTouch(input: { url: URL; referer: string | null; userAgent: string; now: Date }): Touch {
  const params = input.url.searchParams;
  const ref = params.get("ref") ?? params.get("invite");
  // Chemi share links carry the share id (?from= from the database, ?share= from the games) instead of tags.
  const clk = CLICK_IDS.find((key) => params.has(key));
  const chemiShare = !params.has("utm_source") && /^\/chemi(?:\/|$)/.test(input.url.pathname) && (params.has("from") || params.has("share"));
  const values: Touch = {
    src: chemiShare ? "share" : tokenValue(params.get("utm_source")),
    med: chemiShare ? "referral" : tokenValue(params.get("utm_medium")),
    cmp: utmTagValue(params.get("utm_campaign")),
    cnt: chemiShare ? "chemi" : utmTagValue(params.get("utm_content")),
    trm: tokenValue(params.get("utm_term")),
    clk,
    clkv: clk && KEPT_CLICK_IDS.has(clk) ? touchSchema.shape.clkv.safeParse(params.get(clk)?.trim()).data : undefined,
    ref: touchSchema.shape.ref.safeParse(ref?.trim()).data,
    rh: isSignInReturn(params) ? undefined : referrerHost(input.referer, input.url.hostname),
    app: appKind.parse(inAppBrowserKind(input.userAgent)),
    via: appKind.safeParse(params.get("kyaa_browser")).data,
    lp: landingPathPattern(input.url.pathname),
    at: input.now.toISOString(),
  };
  return touchSchema.parse(Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)));
}

/** A tag, an ad click, an invite or another site. */
export function hasTouchSource(touch: Touch): boolean {
  return Boolean(touch.src || touch.med || touch.cmp || touch.clk || touch.ref || touch.rh);
}

/** A visit that says where it came from: a source, or a hand-off from an app. */
export function isExternalEntry(touch: Touch): boolean {
  return hasTouchSource(touch) || Boolean(touch.via);
}

/** The first touch that says something: a source first, then a known app, else the first visit itself. */
export function pickKnownTouch(first: Touch, last: Touch): Touch {
  const inApp = (touch: Touch) => Boolean(touch.via) || touch.app !== "browser";
  return [first, last].find(hasTouchSource) ?? [first, last].find(inApp) ?? first;
}

export function encodeCarry(touch: Touch, now: Date): string {
  // The carry value ends up in addresses and a script-readable cookie: the click id value stays out of both.
  const { clkv: _clickValue, ...carried } = touch;
  return `${encodeTouch(carried)}.${Math.floor(now.getTime() / 1000)}`;
}

/**
 * The visit an in-app browser handed over in the address (?kyaa_t=), seen from the browser that opened it:
 * the original source, path and time stay, and the app it left becomes `via`. Null when absent, stale or unreadable.
 * It is not signed: anyone can already type utm tags, so a forged value gains nothing more.
 */
export function carriedTouch(url: URL, arrival: Touch, now: Date): Touch | null {
  const [value, stamp] = (url.searchParams.get(CARRY_PARAM) ?? "").split(".");
  const age = now.getTime() / 1000 - Number(stamp);
  if (!stamp || !(age >= -300 && age <= CARRY_TTL_SECONDS)) return null;
  const decoded = decodeTouch(value);
  if (!decoded) return null;
  // A click id value never travels in an address, so one found there is not ours.
  const { clkv: _clickValue, ...carried } = decoded;
  const via = carried.app === "browser" ? carried.via : carried.app;
  return { ...arrival, ...carried, app: arrival.app, ...(via ? { via } : {}) };
}

export function encodeTouch(touch: Touch): string {
  return Buffer.from(JSON.stringify(touch), "utf8").toString("base64url");
}

export function decodeTouch(value: string | undefined | null): Touch | null {
  if (!value || value.length > 1536) return null;
  try {
    return touchSchema.safeParse(JSON.parse(Buffer.from(value, "base64url").toString("utf8"))).data ?? null;
  } catch {
    return null;
  }
}

/** Reads one cookie from a raw Cookie header (API routes get no parsed cookie jar). */
export function cookieValue(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}
