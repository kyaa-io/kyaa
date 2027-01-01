import { inAppBrowserKind } from "@/components/login-browser-policy";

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
