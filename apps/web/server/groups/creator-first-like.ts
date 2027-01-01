import "server-only";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/server/auth/cognito/browser-session";
import { EMAIL_BROWSER_COOKIE } from "@/server/auth/cognito/email-browser";
import { FAN_SESSION_COOKIE, FAN_SESSION_PRESENCE_COOKIE } from "@/server/auth/fan-session-cookie";
import { creatorFirstLikePrepaintScript, snsArrivalOfRequest } from "@/features/groups/domain/creator-first-visit";

const SIGN_IN_COOKIES = ["privy-session", "privy-token", SESSION_COOKIE, EMAIL_BROWSER_COOKIE, FAN_SESSION_COOKIE, FAN_SESSION_PRESENCE_COOKIE];

/**
 * The pre-paint script for a creator page read by a browser with no sign-in cookie, or null for a browser that has one:
 * a member's HTML holds no place for the first-visit large like.
 */
export async function creatorFirstLikePrepaint(): Promise<string | null> {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  if (SIGN_IN_COOKIES.some((name) => cookieStore.has(name))) return null;
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
  return creatorFirstLikePrepaintScript(snsArrivalOfRequest({
    userAgent: requestHeaders.get("user-agent") ?? "",
    search: requestHeaders.get("x-byus-search") ?? "",
    referrer: requestHeaders.get("referer") ?? "",
    siteOrigin: `https://${host}`,
  }));
}
