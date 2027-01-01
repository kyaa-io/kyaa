import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { proxy } from "./proxy";

afterEach(() => vi.unstubAllEnvs());

describe("legacy domain redirect", () => {
  it("preserves the exact legacy-domain redirect through the AWS origin host", () => {
    vi.stubEnv("HOSTING_PROVIDER", "aws");vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", "308");
    const headers={"x-forwarded-proto":"https","x-forwarded-host":"www.byus.kr"};
    const response=proxy(new NextRequest("http://internal:3000/live/elina?locale=en",{headers}));
    expect(response.status).toBe(308);expect(response.headers.get("location")).toBe("https://kyaa.io/live/elina?locale=en");
    const wwwKyaa=proxy(new NextRequest("http://internal:3000/live/elina?locale=en",{headers:{...headers,"x-forwarded-host":"www.kyaa.io"}}));
    expect(wwwKyaa.status).toBe(308);expect(wwwKyaa.headers.get("location")).toBe("https://kyaa.io/live/elina?locale=en");
    for(const host of ["kyaa.io","www.kyaa.io.attacker.test","www.byus.kr.attacker.test","byus.kr@attacker.test","byus.kr/path"]){
      expect(proxy(new NextRequest("http://internal:3000/live/elina?locale=en",{headers:{...headers,"x-forwarded-host":host}})).headers.has("location")).toBe(false);
    }
    expect(proxy(new NextRequest("https://origin.kyaa.io/api/auth/cognito/callback?code=test",{headers})).headers.has("location")).toBe(false);
  });
  it.each(["https://byus.kr", "https://www.byus.kr", "https://www.kyaa.io"])("redirects public GET and HEAD from %s without changing the URL", (origin) => {
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", "307");
    for (const method of ["GET", "HEAD"]) {
      const response = proxy(new NextRequest(`${origin}/live/elina?locale=en#schedule`, { method }));
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("https://kyaa.io/live/elina?locale=en#schedule");
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
  });

  it.each(["307", "308"])("moves admin pages to kyaa in %s mode without losing their location or indexing protection", (status) => {
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", status);
    for (const origin of ["https://byus.kr", "https://www.byus.kr", "https://www.kyaa.io"]) {
      for (const path of ["/admin", "/admin/analytics/outbound"]) {
        for (const method of ["GET", "HEAD"]) {
          const suffix = `${path}?lang=en&days=7#details`;
          const response = proxy(new NextRequest(`${origin}${suffix}`, { method }));
          expect(response.status).toBe(Number(status));
          expect(response.headers.get("location")).toBe(`https://kyaa.io${suffix}`);
          expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
          if (status === "307") expect(response.headers.get("cache-control")).toContain("no-store");
          const destination = proxy(new NextRequest(response.headers.get("location")!, { method }));
          expect(destination.headers.has("location")).toBe(false);
          expect(destination.headers.get("x-robots-tag")).toBe("noindex, nofollow");
        }
      }
    }
  });

  it.each(["/live/elina", "/admin?lang=ko"])("supports the final 308 mode for %s without enabling redirects by default", (path) => {
    expect(proxy(new NextRequest(`https://byus.kr${path}`)).headers.has("location")).toBe(false);
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", "308");
    const response = proxy(new NextRequest(`https://byus.kr${path}`));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(`https://kyaa.io${path}`);
    expect(response.headers.has("cache-control")).toBe(false);
  });

  it.each(["", "true", "301", "invalid"])("keeps redirect disabled for value %j", (value) => {
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", value);
    expect(proxy(new NextRequest("https://byus.kr/live/elina")).headers.has("location")).toBe(false);
  });

  it.each([
    "/login", "/my", "/c/elina/tickets", "/settings/kakao/callback", "/connect/instagram/callback", "/s/secret-token", "/t/secret-token",
    "/o/banksy/private", "/api/public/data", "/api/admin/session", "/api/provider/webhook", "/_next/static/chunk.js", "/images/photo.webp",
    "/sw.js", "/manifest.webmanifest", "/favicon.ico", "/c/elina/metadata.json",
  ])("keeps excluded legacy path %s on the old origin", (path) => {
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", "307");
    expect(proxy(new NextRequest(`https://byus.kr${path}`)).headers.has("location")).toBe(false);
  });

  it("keeps www.kyaa.io login, API, callback and file paths on that host and redirects only GET and HEAD pages", () => {
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", "308");
    for (const path of ["/login", "/my", "/api/auth/cognito/callback", "/settings/kakao/callback", "/images/photo.webp", "/favicon.ico", "/live/elina?code=opaque"]) {
      expect(proxy(new NextRequest(`https://www.kyaa.io${path}`)).headers.has("location")).toBe(false);
    }
    expect(proxy(new NextRequest("https://www.kyaa.io/live/elina", { method: "POST" })).headers.has("location")).toBe(false);
    expect(proxy(new NextRequest("https://www.kyaa.io/elina?utm_source=x&locale=ko#top", { method: "HEAD" })).headers.get("location")).toBe("https://kyaa.io/elina?utm_source=x&locale=ko#top");
  });

  it.each(["code", "state", "error", "error_description", "privy_oauth_code", "privy_oauth_state"])(
    "does not redirect an OAuth return carrying %s",
    (key) => {
      vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", "307");
      for (const path of ["/", "/admin", "/admin/analytics/outbound"]) {
        expect(proxy(new NextRequest(`https://byus.kr${path}?lang=en&${key}=opaque`)).headers.has("location")).toBe(false);
      }
    },
  );

  it.each(["307", "308"])("keeps authenticated ticket history on the old host in %s mode for GET and HEAD", (status) => {
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", status);
    for (const method of ["GET", "HEAD"]) {
      const response = proxy(new NextRequest("https://byus.kr/c/elina/tickets?locale=ko", { method }));
      expect(response.headers.has("location")).toBe(false);
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  it.each(["/live/elina", "/admin?lang=ko", "/admin/analytics/outbound?lang=en"])("does not redirect POST, kyaa, preview, local, or insecure lookalike origins for %s", (path) => {
    vi.stubEnv("LEGACY_DOMAIN_REDIRECT_STATUS", "307");
    const requests = [
      new NextRequest(`https://byus.kr${path}`, { method: "POST" }),
      new NextRequest(`https://kyaa.io${path}`),
      new NextRequest(`https://byus-preview.vercel.app${path}`),
      new NextRequest(`http://localhost:3000${path}`),
      new NextRequest(`https://byus.kr.attacker.test${path}`),
      new NextRequest(`http://byus.kr${path}`),
    ];
    for (const request of requests) expect(proxy(request).headers.has("location")).toBe(false);
  });
});

describe("admin API proxy prefilter", () => {
  it("rejects a missing bearer header without an admin payload", async () => {
    const response = proxy(new NextRequest("https://byus.example/api/admin/session"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { code: "UNAUTHENTICATED" } });
  });

  it("only forwards structurally valid bearer requests to the authoritative route gate", () => {
    const request = new NextRequest("https://byus.example/api/admin/session", {
      headers: { authorization: "Bearer opaque-token" },
    });
    const response = proxy(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("release sha header", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  it("marks page responses with a valid RELEASE_SHA, including locale rewrites", () => {
    vi.stubEnv("RELEASE_SHA", sha);
    expect(proxy(new NextRequest("https://byus.example/live/elina")).headers.get("x-release-sha")).toBe(sha);
    expect(proxy(new NextRequest("https://byus.example/live/elina?locale=en")).headers.get("x-release-sha")).toBe(sha);
  });
  it.each([undefined, "", "abc", "0123456789ABCDEF0123456789ABCDEF01234567", `${sha}0`, "g".repeat(40)])("omits the header for %s", (value) => {
    if (value === undefined) vi.stubEnv("RELEASE_SHA", undefined); else vi.stubEnv("RELEASE_SHA", value);
    expect(proxy(new NextRequest("https://byus.example/live/elina")).headers.has("x-release-sha")).toBe(false);
  });
  it("leaves static files and admin API responses alone", () => {
    vi.stubEnv("RELEASE_SHA", sha);
    expect(proxy(new NextRequest("https://byus.example/manifest.webmanifest")).headers.has("x-release-sha")).toBe(false);
    const api = proxy(new NextRequest("https://byus.example/api/admin/session", { headers: { authorization: "Bearer opaque-token" } }));
    expect(api.headers.has("x-release-sha")).toBe(false);
  });
});

describe("page locale proxy", () => {
  it("prevents indexing, caching, framing and referrer leakage of shared tokens", () => {
    const response = proxy(new NextRequest("https://byus.example/s/" + "a".repeat(32)));
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
  });
  it.each(["/creator/instagram", "/connect/instagram", "/connect/instagram/callback"])("keeps %s private and prevents framing/referrer leakage", (path) => {
    const response = proxy(new NextRequest(`https://byus.example${path}`));
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
  });
  it.each(["/creator/instagram", "/connect/instagram", "/connect/instagram/callback"])("maps added UI languages to English on %s", (path) => {
    const response = proxy(new NextRequest(`https://byus.example${path}?locale=ja`));
    expect(response.headers.get("x-middleware-request-x-byus-locale")).toBe("en");
    expect(new URL(response.headers.get("x-middleware-rewrite")!).searchParams.get("locale")).toBe("en");
  });
  it.each(["/my", "/admin", "/passports/id", "/c/ifew/verify/result", "/c/ifew/tickets", "/live/ifew-rehearsal"])("marks %s noindex without replacing authentication", (path) => {
    const response = proxy(new NextRequest(`https://byus.example${path}?locale=en&lang=en`, { headers: { "x-byus-pathname": "/" } }));
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("x-middleware-request-x-byus-pathname")).toBe(path);
  });
  it("hands layouts the query the browser asked with, whatever header the browser sent", () => {
    const search = (url: string) => proxy(new NextRequest(url, { headers: { "x-byus-search": "?utm_medium=social" } })).headers.get("x-middleware-request-x-byus-search");
    expect(search("https://byus.example/elina?locale=ko&kyaa_browser=instagram")).toBe("?locale=ko&kyaa_browser=instagram");
    expect(search("https://byus.example/elina?locale=ko")).toBe("?locale=ko");
    expect(search(`https://byus.example/elina?locale=ko&x=${"a".repeat(2000)}`)).toHaveLength(1024);
    const document = (headers: Record<string, string>) => proxy(new NextRequest("https://byus.example/elina?locale=ko", { headers })).headers.get("x-middleware-request-x-byus-document");
    expect(document({ "x-byus-document": "0" })).toBe("1");
    expect(document({ rsc: "1", "x-byus-document": "1" })).toBe("0");
  });
  it("puts the AdSense snippet only on kyaa.io screens that have page content", () => {
    vi.stubEnv("HOSTING_PROVIDER", "aws");
    const flag = (url: string) => proxy(new NextRequest(url, { headers: { "x-forwarded-proto": "https", "x-forwarded-host": new URL(url).host, "x-byus-adsense": "1" } })).headers.get("x-middleware-request-x-byus-adsense");
    for (const path of ["/", "/elina", "/guide", "/notices/guide-start-kyaa", "/c/elina/raffles", "/about"]) expect(flag(`https://kyaa.io${path}?locale=ko`)).toBe("1");
    for (const path of ["/login", "/my", "/passports", "/community", "/c/elina/leaderboard", "/benefits", "/live/ifew-rehearsal"]) expect(flag(`https://kyaa.io${path}?locale=ko`)).toBe("0");
    expect(flag("https://dev.kyaa.io/?locale=ko")).toBe("0");
    vi.unstubAllEnvs();
  });
  it("keeps public pages indexable", () => {
    const response = proxy(new NextRequest("https://byus.example/live/ifew?locale=en"));
    expect(response.headers.has("x-robots-tag")).toBe(false);
  });
  it("forwards a validated query locale to SSR", () => {
    const response = proxy(new NextRequest("https://byus.example/c/kara?locale=en"));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-request-x-byus-locale")).toBe("en");
  });

  it("uses English when the URL and browser do not select a locale", () => {
    const request = new NextRequest("https://byus.example/passports", {
      headers: { cookie: "byus_locale=en" },
    });
    const response = proxy(request);

    expect(new URL(response.headers.get('x-middleware-rewrite')!).searchParams.get('locale')).toBe('en');
  });

  it.each([['ko-KR', 'ko'], ['en-US', 'en'], ['ja-JP', 'ja'], ['zh-HK', 'zh-Hant']])('keeps creator URLs clean for %s browsers', (language, locale) => {
    const response = proxy(new NextRequest('https://byus.example/elina', { headers: { 'accept-language': language } }));
    expect(response.status).toBe(200);
    expect(response.headers.has('location')).toBe(false);
    expect(response.headers.get('x-middleware-request-x-byus-locale')).toBe(locale);
    expect(new URL(response.headers.get('x-middleware-rewrite')!).searchParams.get('locale')).toBe(locale);
    expect(response.headers.get('vary')).toContain('Cookie');
  });

  it('retains a language selected in this browser after reloading a clean URL', () => {
    const response = proxy(new NextRequest('https://byus.example/elina', { headers: { 'accept-language': 'ko-KR', cookie: 'byus_page_locale=en' } }));
    expect(response.headers.get('x-middleware-request-x-byus-locale')).toBe('en');
    expect(response.headers.has('location')).toBe(false);
  });

  it("uses a supported explicit locale instead of a stale legacy cookie", () => {
    const response = proxy(
      new NextRequest("https://byus.example/?locale=fr", {
        headers: { cookie: "byus_locale=en" },
      }),
    );

    expect(response.headers.get('x-middleware-request-x-byus-locale')).toBe('fr');
    expect(response.headers.has('x-middleware-rewrite')).toBe(false);
  });

  it.each([['ko-KR,ko;q=0.9', 'ko'], ['en-US,ko;q=0.8', 'en'], ['ja-JP', 'ja']])('preserves attendance and login return paths while selecting %s', (language, expected) => {
    for (const path of ['/live/elina?attendanceCode=ELINA2026#fan-code', '/login?returnTo=%2Flive%2Felina%3FattendanceCode%3DELINA2026%23fan-code']) {
      const original = new URL(path, 'https://byus.example');
      const result = proxy(new NextRequest(original, { headers: { 'accept-language': language } }));
      const destination = new URL(result.headers.get('x-middleware-rewrite')!);
      expect(result.status).toBe(200);
      expect(result.headers.has("location")).toBe(false);
      expect(destination.searchParams.get('locale')).toBe(expected);
      expect(destination.searchParams.get('attendanceCode')).toBe(original.searchParams.get('attendanceCode'));
      expect(destination.searchParams.get('returnTo')).toBe(original.searchParams.get('returnTo'));
      expect(destination.hash).toBe(original.hash);
      expect(result.headers.get('cache-control')).toContain('no-store');
    }
  });
  it('does not redirect explicit languages or static assets', () => {
    for (const path of ['/live/elina?locale=ko', '/live/elina?locale=en', '/live/elina?locale=fr', '/live/elina?locale=zh-Hant', '/sw.js', '/manifest.webmanifest']) {
      expect(proxy(new NextRequest(`https://byus.example${path}`)).headers.has('location')).toBe(false);
    }
  });
  it('normalizes duplicate locale parameters without looping or losing the code', () => {
    const first = proxy(new NextRequest('https://byus.example/live/elina?locale=en&locale=ko&attendanceCode=ELINA2026'));
    const destination = new URL(first.headers.get('x-middleware-rewrite')!);
    expect(destination.searchParams.getAll('locale')).toEqual(['en']);
    expect(destination.searchParams.get('attendanceCode')).toBe('ELINA2026');
    expect(proxy(new NextRequest(destination)).headers.has('location')).toBe(false);
  });
  it('does not replay a server action through a language redirect', () => {
    const response = proxy(new NextRequest('https://byus.example/live/elina', { method: 'POST', headers: { 'accept-language': 'ko-KR' } }));
    expect(response.headers.has('location')).toBe(false);
    expect(response.headers.get('x-middleware-request-x-byus-locale')).toBe('ko');
  });

  it("uses callback cookie only when query is absent and localizes manifest requests", () => {
    for (const [path, locale] of [["/settings/kakao/callback", "en"], ["/settings/kakao/callback?locale=ko", "ko"], ["/manifest.webmanifest?locale=en", "en"]]) {
      const response = proxy(new NextRequest(`https://byus.example${path}`, { headers: { cookie: "byus_locale=en" } }));
      const location = response.headers.get('x-middleware-rewrite');
      expect(location ? new URL(location).searchParams.get('locale') : response.headers.get("x-middleware-request-x-byus-locale")).toBe(locale);
    }
  });

  it("uses the existing Admin lang query contract instead of the fan locale query", () => {
    const english = proxy(new NextRequest("https://byus.example/admin?lang=en&locale=ko"));
    const korean = proxy(new NextRequest("https://byus.example/admin?lang=ko&locale=en"));

    expect(english.headers.get("x-middleware-request-x-byus-locale")).toBe("en");
    expect(korean.headers.get("x-middleware-request-x-byus-locale")).toBe("ko");
    const unsupported = proxy(new NextRequest("https://byus.example/admin?lang=ja", { headers: { "accept-language": "ja-JP,ko;q=0.8" } }));
    expect(new URL(unsupported.headers.get("location")!).searchParams.get("lang")).toBe("ko");
  });
});


describe("AWS admin redirect origin", () => {
  it("uses runtime APP_URL and ignores untrusted request host headers", () => {
    vi.stubEnv("HOSTING_PROVIDER", "aws");
    vi.stubEnv("APP_URL", "https://staging.kyaa.io");
    const response = proxy(new NextRequest("http://internal:3000/admin?keep=yes", {
      headers: { host: "attacker.example", "x-forwarded-host": "attacker.example" },
    }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://staging.kyaa.io/admin?keep=yes&lang=en");
  });
  it.each([undefined, "https://user:password@kyaa.io", "//attacker.example", "https://kyaa.io/path", "https://kyaa.io/?next=attacker", "javascript:alert(1)"])("fails closed for invalid APP_URL %s", (appUrl) => {
    vi.stubEnv("HOSTING_PROVIDER", "aws");
    vi.stubEnv("APP_URL", appUrl);
    const response = proxy(new NextRequest("https://origin-alb.example/admin"));
    expect(response.status).toBe(503);
    expect(response.headers.has("location")).toBe(false);
  });
  it("preserves request origins outside AWS", () => {
    vi.stubEnv("HOSTING_PROVIDER", "vercel");
    vi.stubEnv("APP_URL", "https://other.example");
    expect(proxy(new NextRequest("https://preview.example/admin")).headers.get("location")).toBe("https://preview.example/admin?lang=en");
  });
});

describe("old open-app links", () => {
  const passport = "/s/0123456789abcdef0123456789abcdef";
  it.each(["GET", "HEAD"])("answers %s with a 302 to the web destination and keeps its query, hash, and UTM values", (method) => {
    const response = proxy(new NextRequest(`https://kyaa.io/open-app?returnTo=${encodeURIComponent(`${passport}?locale=ko`)}&utm_source=push#x`, { method }));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`https://kyaa.io${passport}?locale=ko&utm_source=push`);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
  it("sends a missing, unsafe, or off-site destination home", () => {
    for (const query of ["", "?returnTo=https%3A%2F%2Fevil.test", "?returnTo=%2F%2Fevil.test", "?invalid=1&locale=en"]) {
      const response = proxy(new NextRequest(`https://kyaa.io/open-app${query}`));
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(query.includes("locale=en") ? "https://kyaa.io/?locale=en" : "https://kyaa.io/");
    }
  });
  it("leaves other methods alone", () => {
    expect(proxy(new NextRequest("https://kyaa.io/open-app?returnTo=%2Flive", { method: "POST" })).headers.get("location")).toBeNull();
  });
  it("does not touch other paths", () => {
    expect(proxy(new NextRequest("https://kyaa.io/live")).status).not.toBe(302);
  });
});

describe("storage upload CSP outside AWS hosting", () => {
  it("permits only the configured upload bucket when local S3 storage is enabled", () => {
    vi.stubEnv("HOSTING_PROVIDER", "");
    vi.stubEnv("AWS_STORAGE_ENABLED", "true");
    vi.stubEnv("S3_PRIVATE_BUCKET", "byus-dev-private");
    vi.stubEnv("AWS_REGION", "ap-northeast-2");
    const response = proxy(new NextRequest("http://localhost:3000/benefits?locale=ko"));
    expect(response.headers.get("Content-Security-Policy")).toContain("https://byus-dev-private.s3.ap-northeast-2.amazonaws.com/mobile-media/");
    expect(response.headers.get("Content-Security-Policy")).not.toContain("https://*.s3");
  });
  it.each([["cognito", false], ["privy", true]] as const)("opens the Privy login origins only in privy mode (AUTH_PROVIDER=%s)", (authProvider, opened) => {
    vi.stubEnv("HOSTING_PROVIDER", "");
    vi.stubEnv("AWS_STORAGE_ENABLED", "true");
    vi.stubEnv("AUTH_PROVIDER", authProvider);
    const csp = proxy(new NextRequest("http://localhost:3000/benefits?locale=ko")).headers.get("Content-Security-Policy") ?? "";
    expect(csp.includes("https://auth.privy.io")).toBe(opened);
    expect(csp.includes("wss://relay.walletconnect.com")).toBe(opened);
  });

  it("opens the Gleam widget origins on /follow only", () => {
    vi.stubEnv("HOSTING_PROVIDER", "");
    vi.stubEnv("AWS_STORAGE_ENABLED", "true");
    const follow = proxy(new NextRequest("http://localhost:3000/follow?locale=ko")).headers.get("Content-Security-Policy") ?? "";
    expect(follow).toMatch(/script-src [^;]*https:\/\/widget\.gleamjs\.io/);
    expect(follow).toMatch(/frame-src [^;]*https:\/\/gleam\.io/);
    for (const path of ["/benefits?locale=ko", "/s/x?locale=ko", "/follow/x?locale=ko"]) {
      expect(proxy(new NextRequest(`http://localhost:3000${path}`)).headers.get("Content-Security-Policy")).not.toContain("gleam");
    }
  });
  it("keeps storage origins closed when storage is disabled", () => {
    vi.stubEnv("HOSTING_PROVIDER", "");
    vi.stubEnv("AWS_STORAGE_ENABLED", "false");
    expect(proxy(new NextRequest("http://localhost:3000/benefits?locale=ko")).headers.get("Content-Security-Policy")).toBeNull();
  });
});

describe("raffle invite landing count", () => {
  it("logs one line for an opened invite address, without the code, and not for other requests", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    proxy(new NextRequest("https://kyaa.io/s/raffle?invite=AB2300000000000000000001"));
    expect(info).toHaveBeenCalledExactlyOnceWith("RAFFLE_INVITE_LANDING");
    info.mockClear();
    proxy(new NextRequest("https://kyaa.io/s/raffle"));
    proxy(new NextRequest("https://kyaa.io/s/raffle?invite=AB2300000000000000000001", { headers: { rsc: "1" } }));
    proxy(new NextRequest("https://kyaa.io/s/other?invite=AB2300000000000000000001"));
    expect(info).not.toHaveBeenCalled();
    info.mockRestore();
  });
});
