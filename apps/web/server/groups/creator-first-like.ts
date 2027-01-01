import "server-only";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/server/auth/cognito/browser-session";
import { EMAIL_BROWSER_COOKIE } from "@/server/auth/cognito/email-browser";
import { FAN_SESSION_COOKIE, FAN_SESSION_PRESENCE_COOKIE } from "@/server/auth/fan-session-cookie";
import { creatorFirstLikePrepaintScript, snsArrivalOfRequest } from "@/features/groups/domain/creator-first-visit";

const SIGN_IN_COOKIES = ["privy-session", "privy-token", SESSION_COOKIE, EMAIL_BROWSER_COOKIE, FAN_SESSION_COOKIE, FAN_SESSION_PRESENCE_COOKIE];

/**
 * For a creator page read by a browser with no sign-in cookie: `{ script }`, the pre-paint script of a whole document,
 * or `{ script: null }` for a navigation inside the app (React does not run a script it renders in the browser; the
 * page's own layout effect answers before that paint). Null for a browser that has a sign-in cookie: a member's HTML
 * holds no place for the first-visit large like.
 */
export async function creatorFirstLikePrepaint(): Promise<{ script: string | null } | null> {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  if (SIGN_IN_COOKIES.some((name) => cookieStore.has(name))) return null;
  if (requestHeaders.get("x-byus-document") !== "1") return { script: null };
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
  return { script: creatorFirstLikePrepaintScript(snsArrivalOfRequest({
    userAgent: requestHeaders.get("user-agent") ?? "",
    search: requestHeaders.get("x-byus-search") ?? "",
    referrer: requestHeaders.get("referer") ?? "",
    siteOrigin: `https://${host}`,
  })) };
}
