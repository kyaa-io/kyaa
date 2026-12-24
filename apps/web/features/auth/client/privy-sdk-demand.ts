// When does a page need Privy's sign-in SDK (IMPROVE-PERF-PRIVY-DEFER-1224)? A visitor with no sign-in trace never needs it on
// the pages that only read, so those pages do not download it. SDK-free on purpose: the server layout and the page both import this.
import { readFanSessionHint } from "./fan-session";
import { mayHaveSession } from "./session-hint";

/** Pages that are about signing in. Same test as the login page check in privy-root.island.tsx, plus the admin sign-in. */
export function pathNeedsPrivySdk(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/login/") || pathname === "/admin" || pathname.startsWith("/admin/");
}

/**
 * The server decides before the first byte: the presence cookie means this browser holds a member session, so the SDK chunk is in the first
 * HTML exactly as before. KYAA_PRIVY_SDK_ALWAYS=true puts every visitor back on the old behaviour without a code change.
 */
export function privySdkWantedByServer({ pathname, cookiePresent, env }: { pathname: string; cookiePresent: boolean; env: Record<string, string | undefined> }): boolean {
  return env.KYAA_PRIVY_SDK_ALWAYS === "true" || cookiePresent || pathNeedsPrivySdk(pathname);
}

/** Browser only. A sign-in coming back from Google or Apple lands with these parameters, on any page. */
function oauthReturnInAddress(): boolean {
  try { return [...new URLSearchParams(window.location.search).keys()].some((key) => key.startsWith("privy_oauth_")); } catch { return false; }
}

/** Browser only. Anything a signed-in member leaves behind: Privy's token, kyaa's hints, the presence cookie, an OAuth return. */
export function signInTracePresent(): boolean {
  return mayHaveSession() || readFanSessionHint() !== null || oauthReturnInAddress();
}
