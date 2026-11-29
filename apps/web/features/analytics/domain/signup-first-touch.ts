import { SITE_URL } from "@/lib/site-url";
import { classifyAcquisitionChannel, entryLanding, type AcquisitionChannel, type AcquisitionLanding } from "./acquisition-attribution";
import { FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE, captureTouch, cookieValue, decodeTouch, hasTouchSource, pickKnownTouch, type Touch } from "./first-touch";

/**
 * The properties of the one acquisition event the server writes for every new member (the database adds
 * attribution: "signup_server"). The daily inflow report, the sign-up alert and /admin/traffic read it.
 */
export type SignupHandoff = {
  channel: AcquisitionChannel;
  landing: AcquisitionLanding;
  occurredAt: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  referrerHost?: string;
  landingPath?: string;
  kol?: string;
  /** The app whose built-in browser the visit started in. */
  inApp?: Exclude<Touch["app"], "browser">;
  /** Only when nothing at all says where the visit came from and there was no first-visit cookie. */
  unknownReason?: NonNullable<Touch["why"]>;
};

export type SignupTouches = { first: Touch; last: Touch; handoff: SignupHandoff };

export function signupHandoff(first: Touch, last: Touch): SignupHandoff {
  const touch = pickKnownTouch(first, last);
  const classified = classifyAcquisitionChannel({
    searchParams: new URLSearchParams({ ...(touch.src ? { utm_source: touch.src } : {}), ...(touch.med ? { utm_medium: touch.med } : {}), ...(touch.clk ? { [touch.clk]: "1" } : {}) }),
    referrer: touch.rh ? `https://${touch.rh}/` : "",
    siteOrigin: SITE_URL,
  });
  const inApp = touch.via ?? touch.app;
  const campaign = touch.cmp;
  const kol = touch.src === "x" && touch.med === "kol" && campaign && /^[a-z0-9_]{1,15}$/.test(campaign)
    && (touch.lp === "/s/raffle" || touch.lp === "/login") ? campaign : undefined;
  const values: SignupHandoff = {
    // A tag or an invite with an unlisted medium (dm, offline) is still not a direct visit.
    channel: classified === "direct" && hasTouchSource(touch) ? "referral" : classified,
    landing: (touch.lp && entryLanding(touch.lp)) || "other",
    occurredAt: touch.at,
    utmSource: touch.src,
    utmMedium: touch.med,
    utmCampaign: touch.cmp,
    utmContent: touch.cnt,
    referrerHost: touch.rh,
    landingPath: touch.lp,
    kol,
    inApp: inApp === "browser" ? undefined : inApp,
    unknownReason: !hasTouchSource(touch) && inApp === "browser" ? touch.why : undefined,
  };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as SignupHandoff;
}

/** Our own page address sent with the sign-in request, when the browser sent one. */
function ownPageAddress(headers: Headers): URL | null {
  try {
    const referer = new URL(headers.get("referer") ?? "");
    const site = new URL(SITE_URL).hostname;
    const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(":")[0];
    return referer.hostname === host || referer.hostname === site || referer.hostname.endsWith(`.${site}`) ? referer : null;
  } catch {
    return null;
  }
}

/**
 * Every sign-up gets a first touch: the visit cookies, or, when there are none, one built from the sign-in request
 * itself (our page address and the in-app browser kind) that says why. The database keeps it only for a new member.
 */
export function signupTouches(headers: Headers, now: Date): SignupTouches {
  const cookies = headers.get("cookie");
  const raw = cookieValue(cookies, FIRST_TOUCH_COOKIE);
  const storedLast = decodeTouch(cookieValue(cookies, LAST_TOUCH_COOKIE));
  let first = decodeTouch(raw) ?? storedLast;
  if (!first) {
    const page = ownPageAddress(headers);
    const seen = captureTouch({ url: page ?? new URL(SITE_URL), referer: null, userAgent: headers.get("user-agent") ?? "", now });
    first = { ...seen, why: raw ? "cookie_unreadable" : "no_cookie" };
    if (!page) delete first.lp;
  }
  const last = storedLast ?? first;
  return { first, last, handoff: signupHandoff(first, last) };
}
