import { rewardedExchangeDecision } from "@/features/group-wallet/rewarded-config";
import { NextRequest, NextResponse } from "next/server";
import { isNoContentPath, isPrivatePath, isRehearsalPath, isSearchableRaffleAddress } from "./seo/metadata";
import { isInstagramManagementPath, requestLocale } from "./components/locale-path";
import { isAppLocale } from "./i18n/locales";
import { adsenseEnabled, awsStorageContentSecurityPolicy, gleamWidgetPaths, privySignInEnabled } from "./security-headers";
import { isAwsHosting } from "./server/config/hosting";
import { releaseSha } from "./server/config/release-sha";
import { readGa4MeasurementId } from "./features/analytics/domain/ga4-id";
import { openAppWebPath } from "./server/app-link/open-app-redirect";
import { isCrawlerUserAgent } from "./seo/bots";
import { requiresGoogleBrowserHandoff } from "./components/login-browser-policy";
import { CARRY_COOKIE, CARRY_TTL_SECONDS } from "./features/analytics/domain/carry-param";
import { NOT_AN_ENTRY } from "./features/analytics/domain/acquisition-attribution";
import { FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE, TOUCH_MAX_AGE_SECONDS, captureTouch, carriedTouch, decodeTouch, encodeCarry, encodeTouch, isExternalEntry, pickKnownTouch } from "./features/analytics/domain/first-touch";

const LEGACY_APP_ORIGINS = new Set(["https://byus.kr", "https://www.byus.kr", "https://www.kyaa.io"]);
const OAUTH_RETURN_PARAMETERS = new Set(["code", "state", "error", "error_description"]);

function legacyRedirectStatus(): 307 | 308 | null {
  const value = process.env.LEGACY_DOMAIN_REDIRECT_STATUS;
  return value === "307" ? 307 : value === "308" ? 308 : null;
}

function preservesLegacyOrigin(request: NextRequest): boolean {
  const path = request.nextUrl.pathname;
  return (isPrivatePath(path) && !/^\/admin(?:\/|$)/.test(path))
    || /^\/(?:api|_next|images)(?:\/|$)/.test(path)
    || /(?:^|\/)(?:callback|webhook)(?:\/|$)/.test(path)
    || /^\/(?:t|o)(?:\/|$)/.test(path)
    || path === "/sw.js"
    || path === "/manifest.webmanifest"
    || /(?:^|\/)metadata\.json$/.test(path)
    || /\.[a-z0-9]+$/i.test(path)
    || [...request.nextUrl.searchParams.keys()].some((key) =>
      OAUTH_RETURN_PARAMETERS.has(key) || key.startsWith("privy_oauth_"));
}

/** First page request: keep where the visitor came from in first-party cookies, before any script or sign-in SDK loads. */
function rememberTouch(request: NextRequest, response: NextResponse, isPage: boolean): void {
  if (request.method !== "GET" || !isPage || NOT_AN_ENTRY.test(request.nextUrl.pathname)) return;
  if (request.headers.has("rsc") || request.headers.has("next-router-prefetch")
    || /prefetch|prerender/i.test(`${request.headers.get("purpose") ?? ""} ${request.headers.get("sec-purpose") ?? ""}`)) return;
  const userAgent = request.headers.get("user-agent") ?? "";
  if (!userAgent || isCrawlerUserAgent(userAgent)) return;
  const hasFirst = request.cookies.has(FIRST_TOUCH_COOKIE);
  const now = new Date();
  const arrival = captureTouch({ url: request.nextUrl, referer: request.headers.get("referer"), userAgent, now });
  // An in-app browser handed its visit over in the address: it is the first visit of this browser, if it has none.
  const touch = carriedTouch(request.nextUrl, arrival, now) ?? arrival;
  const secure = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  if (requiresGoogleBrowserHandoff(userAgent)) {
    // Script-readable on purpose: the page adds it to the addresses that leave this app's browser. Same fields, no PII.
    const first = decodeTouch(request.cookies.get(FIRST_TOUCH_COOKIE)?.value) ?? touch;
    const latest = isExternalEntry(touch) ? touch : decodeTouch(request.cookies.get(LAST_TOUCH_COOKIE)?.value) ?? touch;
    response.cookies.set(CARRY_COOKIE, encodeCarry(pickKnownTouch(first, latest), now),
      { sameSite: "lax", secure, path: "/", maxAge: CARRY_TTL_SECONDS });
  }
  if (hasFirst && !isExternalEntry(touch)) return;
  const cookie = { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: TOUCH_MAX_AGE_SECONDS } as const;
  const value = encodeTouch(touch);
  if (!hasFirst) response.cookies.set(FIRST_TOUCH_COOKIE, value, cookie);
  response.cookies.set(LAST_TOUCH_COOKIE, value, cookie);
}

export function proxy(request: NextRequest): NextResponse {
  const redirectStatus = legacyRedirectStatus();
  const viewerOrigin = isAwsHosting() && request.headers.get("x-forwarded-proto") === "https"
    ? `https://${request.headers.get("x-forwarded-host") ?? ""}` : request.nextUrl.origin;
  if (redirectStatus && (request.method === "GET" || request.method === "HEAD")
    && LEGACY_APP_ORIGINS.has(viewerOrigin) && !preservesLegacyOrigin(request)) {
    const destination = request.nextUrl.clone();
    destination.protocol = "https:";
    destination.host = "kyaa.io";
    destination.port = "";
    const response = NextResponse.redirect(destination, redirectStatus);
    if (redirectStatus === 307) response.headers.set("Cache-Control", "private, no-store");
    if (isPrivatePath(request.nextUrl.pathname)) response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  // kyaa is a web service: old "open in app" links (shared posts, stored notifications) go straight to the web page they pointed to.
  if (request.nextUrl.pathname === "/open-app" && (request.method === "GET" || request.method === "HEAD")) {
    // An absolute Location: the production proxy rejects a relative one (TypeError: Invalid URL → 500).
    const response = NextResponse.redirect(new URL(openAppWebPath(request.nextUrl.searchParams), request.nextUrl), 302);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  if (!request.nextUrl.pathname.startsWith("/api/admin/")) {
    const isAdminPage =
      request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/");
    const queryKey = isAdminPage ? "lang" : "locale";
    const requestedLocale = request.nextUrl.searchParams.get(queryKey);
    const locale = requestLocale(request.nextUrl.pathname, requestedLocale, request.cookies.get("byus_locale")?.value, request.headers.get("accept-language"), isAdminPage ? null : request.cookies.get("byus_page_locale")?.value);
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-byus-locale", locale);
    requestHeaders.set("x-byus-pathname", request.nextUrl.pathname);
    // The query the browser asked with (always overwritten here). A layout cannot read it otherwise.
    requestHeaders.set("x-byus-search", request.nextUrl.search.slice(0, 1024));
    // 1 when the browser asked for a whole document, 0 for a navigation inside the app (always overwritten here).
    requestHeaders.set("x-byus-document", request.headers.has("rsc") ? "0" : "1");
    // Counts opened friend-invite addresses of the raffle in the server log (no code is written). Link-preview fetches by messengers are included.
    if (request.method === "GET" && request.nextUrl.pathname === "/s/raffle" && request.nextUrl.searchParams.has("invite") && !request.headers.has("rsc")) console.info("RAFFLE_INVITE_LANDING");
    // Always overwritten here, so a browser cannot send it in: the layout loads AdSense only when this says 1.
    const adsense = isAwsHosting() && adsenseEnabled(viewerOrigin);
    // The snippet goes only on screens that have page content: not on sign-in, member-only or pass-through screens.
    const adsensePage = adsense && !isPrivatePath(request.nextUrl.pathname) && !isNoContentPath(request.nextUrl.pathname) && !isRehearsalPath(request.nextUrl.pathname);
    requestHeaders.set("x-byus-adsense", adsensePage ? "1" : "0");
    // Resolve page queries internally, keeping the browser/share URL language-free.
    // Static resources retain their exact URLs; admin keeps its lang contract.
    const needsLocale = (isAdminPage || isInstagramManagementPath(request.nextUrl.pathname) ? requestedLocale !== "ko" && requestedLocale !== "en" : !isAppLocale(requestedLocale))
      || request.nextUrl.searchParams.getAll(queryKey).length > 1;
    const isPage = !/\.[a-z0-9]+$/i.test(request.nextUrl.pathname);
    const destination = request.nextUrl.clone();
    destination.searchParams.set(queryKey, locale);
    const resolve = needsLocale && isPage && (request.method === "GET" || request.method === "HEAD");
    if (resolve && isAdminPage && isAwsHosting()) {
      try {
        const origin = new URL(process.env.APP_URL ?? "");
        if ((origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "localhost"))
          || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Invalid app origin");
        destination.protocol = origin.protocol;
        destination.host = origin.host;
        destination.port = origin.port;
      } catch {
        return NextResponse.json({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
      }
    }
    const response = resolve
      ? isAdminPage ? NextResponse.redirect(destination, 307) : NextResponse.rewrite(destination, { request: { headers: requestHeaders } })
      : NextResponse.next({ request: { headers: requestHeaders } });
    if (process.env.AWS_STORAGE_ENABLED === "true"
      && !request.nextUrl.pathname.startsWith("/connect/instagram/")) {
      response.headers.set("Content-Security-Policy", awsStorageContentSecurityPolicy({
        rewardedAds: rewardedExchangeDecision(process.env).enabled,
        ga4: readGa4MeasurementId(process.env.GA4_MEASUREMENT_ID) !== "",
        adsense,
        bucket: process.env.S3_PRIVATE_BUCKET, region: process.env.AWS_REGION,
        stage: request.nextUrl.pathname === "/admin/wave-stage",
        privy: privySignInEnabled(process.env),
        shorts: request.nextUrl.pathname === "/shorts",
        gleam: gleamWidgetPaths.has(request.nextUrl.pathname),
      }));
    }
    // Lets a screenshot check confirm which deployment served the page; same value /api/health/live already shows.
    const sha = isPage ? releaseSha() : undefined;
    if (sha) response.headers.set("x-release-sha", sha);
    if (resolve) {
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("Vary", "Accept-Language, Cookie");
    }
    if ((isPrivatePath(request.nextUrl.pathname) || isRehearsalPath(request.nextUrl.pathname))
      && !isSearchableRaffleAddress(request.nextUrl.pathname, request.nextUrl.searchParams)) {
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    if (/^\/(?:creator|connect)(?:\/|$)/.test(request.nextUrl.pathname)) {
      response.headers.set("Cache-Control", "private, no-store, max-age=0");
      response.headers.set("Referrer-Policy", "same-origin");
      response.headers.set("X-Frame-Options", "DENY");
    }
    if (/^\/s(?:\/|$)/.test(request.nextUrl.pathname)) {
      response.headers.set("Cache-Control", "private, no-store, max-age=0");
      response.headers.set("Referrer-Policy", "no-referrer");
      response.headers.set("X-Frame-Options", "DENY");
    }
    rememberTouch(request, response, isPage);
    return response;
  }

  const authorization = request.headers.get("authorization")?.trim() ?? "";
  if (!/^Bearer[ \t]+[^\s]+$/i.test(authorization)) {
    return NextResponse.json(
      { error: { code: "UNAUTHENTICATED" } },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }

  // This is only an inexpensive structural prefilter. Every admin route must
  // independently verify Privy identity and database authorization server-side.
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/admin/:path*",
    "/((?!api/|_next/static|_next/image|favicon.ico|sw.js|images/).*)",
  ],
};
