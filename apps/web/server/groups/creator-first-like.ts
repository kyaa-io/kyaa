import "server-only";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/server/auth/cognito/browser-session";
import { EMAIL_BROWSER_COOKIE } from "@/server/auth/cognito/email-browser";
import { FAN_SESSION_COOKIE, FAN_SESSION_PRESENCE_COOKIE } from "@/server/auth/fan-session-cookie";
import { creatorFirstLikePrepaintScript, snsArrivalOfRequest, type CreatorFirstLikeSeed } from "@/features/groups/domain/creator-first-visit";

const SIGN_IN_COOKIES = ["privy-session", "privy-token", SESSION_COOKIE, EMAIL_BROWSER_COOKIE, FAN_SESSION_COOKIE, FAN_SESSION_PRESENCE_COOKIE];

/**
 * The seed of a page's first-visit large like, and the pre-paint script of a page that holds its place.
 * A browser with a sign-in cookie gets neither: a member's HTML holds no place. `creatorPage` is false when the server did not
 * read a creator page, which also happens when a read failed, so that is `unknown` and never taken for a sign-in.
 */
export async function creatorFirstLikeSeed(creatorPage: boolean): Promise<{ seed: CreatorFirstLikeSeed; script: string | null }> {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  if (SIGN_IN_COOKIES.some((name) => cookieStore.has(name))) return { seed: "signed-in", script: null };
  if (!creatorPage) return { seed: "unknown", script: null };
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
  const script = creatorFirstLikePrepaintScript(snsArrivalOfRequest({
    userAgent: requestHeaders.get("user-agent") ?? "",
    search: requestHeaders.get("x-byus-search") ?? "",
    referrer: requestHeaders.get("referer") ?? "",
    siteOrigin: `https://${host}`,
  }));
  return { seed: "held", script };
}
