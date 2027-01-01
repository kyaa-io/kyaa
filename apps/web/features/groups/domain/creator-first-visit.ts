import { inAppBrowserKind } from "@/components/login-browser-policy";
import { ACQUISITION_ENTRY_EVALUATED_KEY, ACQUISITION_TOUCH_STORAGE_KEY, classifyAcquisitionChannel } from "@/features/analytics/domain/acquisition-attribution";

/** SNS apps whose visitors get the large like on their first creator page. */
const SNS_APPS = ["instagram", "threads", "facebook", "tiktok", "x"];
/** This browser has opened a creator page before, whoever it was and however it came (localStorage). */
const SEEN_KEY = "byus.creator-page.seen.v1";
/** This tab's answer, decided once: `first` or `return` (sessionStorage). */
const VISIT_KEY = "byus.creator-page.visit.v1";
/** The SNS app that sent this tab to the phone's browser; only the app's name is kept (sessionStorage). */
const SNS_ENTRY_KEY = "byus.creator-page.sns-entry.v1";

/** Called where `kyaa_browser` leaves the address, so the tab still knows which app it came from. */
export function rememberSnsEntry(app: string): void {
  if (!SNS_APPS.includes(app)) return;
  try { window.sessionStorage.setItem(SNS_ENTRY_KEY, app); } catch { /* Without storage the visit is not counted as a first one. */ }
}

/**
 * Whether this tab is on its first creator-page visit, from SNS, signed out. Call it on every creator page: it also
 * records that this browser has seen one. Signing in turns the tab into `return` for good. Blocked storage means no.
 */
export function enterCreatorPage({ signedIn, touchChannel }: { signedIn: boolean; touchChannel: () => string | undefined }): boolean {
  try {
    const { sessionStorage: tab, localStorage: browser } = window;
    const stored = tab.getItem(VISIT_KEY);
    const fromSns = () => tab.getItem(SNS_ENTRY_KEY) !== null
      // The arrival strip may not have taken the marker off the address yet.
      || SNS_APPS.includes(new URLSearchParams(window.location.search).get("kyaa_browser") ?? "")
      || SNS_APPS.includes(inAppBrowserKind(navigator.userAgent))
      || touchChannel() === "social";
    const first = !signedIn && (stored ? stored === "first" : browser.getItem(SEEN_KEY) === null && fromSns());
    tab.setItem(VISIT_KEY, first ? "first" : "return");
    browser.setItem(SEEN_KEY, "1");
    return first;
  } catch {
    return false;
  }
}

/**
 * What the server's HTML says about the first-visit large like:
 * - `held`: a signed-out browser's creator page. The place is in the HTML and the pre-paint script answers.
 * - `unknown`: no sign-in cookie, but the server could not tell that this is a creator page (a public read failed). The browser's own reads answer.
 * - `signed-in`: the request had a sign-in cookie. There is no large like, even before the browser confirms the session.
 */
export type CreatorFirstLikeSeed = "held" | "unknown" | "signed-in";

/** Set on `<html>` before the first paint when this tab's creator-page visit is a first one from SNS. */
export const CREATOR_FIRST_LIKE_ATTRIBUTE = "data-creator-first-like";

/** What the request alone says about an SNS arrival: the app's own browser or its handoff marker, and the channel of a fresh first touch. */
export function snsArrivalOfRequest(input: { userAgent: string; search: string; referrer: string; siteOrigin: string }): { app: boolean; channel: boolean } {
  const query = new URLSearchParams(input.search);
  return {
    app: SNS_APPS.includes(inAppBrowserKind(input.userAgent)) || SNS_APPS.includes(query.get("kyaa_browser") ?? ""),
    channel: classifyAcquisitionChannel({ searchParams: query, referrer: input.referrer, siteOrigin: input.siteOrigin }) === "social",
  };
}

/**
 * Runs in the server HTML of a signed-out creator page, before anything is painted. It gives `enterCreatorPage`'s answer for
 * this document (the request's part is passed in, the browser's storage is read here). A first visit is written as the tab's
 * answer, so the hook reads the same one after hydration, and marks `<html>` so the large like's place is in the first paint.
 * Anything else is left for the hook to settle: a request that reached the server without its referrer says nothing about the visit.
 */
export function creatorFirstLikePrepaintScript(arrival: { app: boolean; channel: boolean }): string {
  const key = (value: string) => JSON.stringify(value);
  return `(()=>{try{var t=sessionStorage,v=t.getItem(${key(VISIT_KEY)}),f;if(v)f=v==="first";else{var s=${arrival.app}||t.getItem(${key(SNS_ENTRY_KEY)})!==null;if(!s){var a=t.getItem(${key(ACQUISITION_TOUCH_STORAGE_KEY)});if(a){try{s=JSON.parse(a).channel==="social"}catch(e){}}else s=${arrival.channel}&&!t.getItem(${key(ACQUISITION_ENTRY_EVALUATED_KEY)})}f=s&&localStorage.getItem(${key(SEEN_KEY)})===null;if(f)t.setItem(${key(VISIT_KEY)},"first")}if(f)document.documentElement.setAttribute(${key(CREATOR_FIRST_LIKE_ATTRIBUTE)},"")}catch(e){}})();`;
}
