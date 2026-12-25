import { APP_LOCALES } from "@/i18n/locales";
import { communityCopy } from "@/i18n/catalogs/features__community";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MONGOLIAN_TRANSLATED_PATHS, canonicalUrl, contentPageMetadata, creatorPageDescription, creatorPageTitle, listPageDescription, listPageDescriptions, translatedPageMetadata, isScheduleOnlyLive, isSearchableNoticeCategory, isNoContentPath, DEFAULT_SHARE_IMAGE, defaultShareImage, isPrivatePath, openGraphLocale, pageCopy, publicMetadata, shareImageUrl, shareOrigin } from "./metadata";
import { TRANSLATED_PUBLIC_PATHS, buildSitemap } from "./sitemap";
import robots from "@/app/robots";
import { htmlLimitedBots, isCrawlerUserAgent } from "./bots";
import { llmsText } from "./llms";

describe("public search and sharing metadata", () => {
  describe("share picture origin per environment", () => {
    afterEach(() => vi.unstubAllEnvs());
    it.each([
      ["https://kyaa.io", "https://kyaa.io"],
      ["https://www.kyaa.io", "https://kyaa.io"],
      ["", "https://kyaa.io"],
      ["not a url", "https://kyaa.io"],
      ["https://dev.kyaa.io", "https://dev.kyaa.io"],
      ["https://staging.kyaa.io", "https://staging.kyaa.io"],
      ["http://localhost:3000", "http://localhost:3000"],
      ["http://dev.kyaa.io", "https://kyaa.io"],
      ["https://evil.test", "https://kyaa.io"],
      ["https://dev.kyaa.io.evil.test", "https://kyaa.io"],
      ["https://user:pw@dev.kyaa.io", "https://kyaa.io"],
    ])("reads %s as %s", (appUrl, expected) => {
      expect(shareOrigin({ NEXT_PUBLIC_APP_URL: appUrl })).toBe(expected);
    });
    it("leaves production's og:image, twitter image and default picture exactly as they were", () => {
      vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://kyaa.io");
      expect(defaultShareImage()).toBe(DEFAULT_SHARE_IMAGE);
      const meta = publicMetadata({ path: "/live/ifew", locale: "en", title: "t", description: "d" });
      expect(meta.openGraph).toMatchObject({ images: [{ url: "https://kyaa.io/share/default.png", width: 1200, height: 630 }] });
      expect(shareImageUrl("https://kyaa.io/share/jjinfan/elina.png")).toBe("https://kyaa.io/share/jjinfan/elina.png");
      expect(shareImageUrl("/public-assets/cms-assets/a.png")).toBe(`https://kyaa.io/_next/image?${new URLSearchParams({ url: "/public-assets/cms-assets/a.png", w: "1200", q: "75" })}`);
      expect(new URL(shareImageUrl("https://kyaa.io/public-assets/a.png")).origin).toBe("https://kyaa.io");
    });
    it("points dev's og:image and twitter image at dev, while the canonical URL stays on the site", () => {
      vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dev.kyaa.io");
      const meta = publicMetadata({ path: "/elina", locale: "ko", title: "t", description: "d", image: new URL("/share/jjinfan/elina?locale=ko", shareOrigin()).href });
      expect(meta.openGraph).toMatchObject({ url: "https://kyaa.io/elina?locale=ko", images: [{ url: "https://dev.kyaa.io/share/jjinfan/elina?locale=ko" }] });
      expect(meta.twitter).toMatchObject({ images: [{ url: "https://dev.kyaa.io/share/jjinfan/elina?locale=ko" }] });
      expect(publicMetadata({ path: "/live/ifew", locale: "en", title: "t", description: "d" }).openGraph).toMatchObject({ images: [{ url: "https://dev.kyaa.io/share/default.png", width: 1200, height: 630 }] });
      expect(shareImageUrl("https://dev.kyaa.io/public-assets/cms-assets/a.png")).toContain("https://dev.kyaa.io/_next/image?");
    });
  });
  it.each(["facebookexternalhit/1.1", "Twitterbot", "kakaotalk-scrap/1.0", "TelegramBot", "Yeti", "OAI-SearchBot", "Daumoa/4.0", "Googlebot", "Bingbot", "PerplexityBot", "Claude-SearchBot", "GPTBot/1.2", "Mozilla/5.0 AppleWebKit/537.36 (compatible; ChatGPT-User/1.0)", "ClaudeBot/1.0", "Claude-User/1.0", "Perplexity-User/1.0", "meta-externalagent/1.1", "Mozilla/5.0 (compatible; Amazonbot/0.1)", "Applebot-Extended", "CCBot/2.0", "Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)"])("sends metadata in the head to %s", (agent) => {
    expect(htmlLimitedBots.test(agent)).toBe(true);
  });
  it.each([
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:133.0) Gecko/20100101 Firefox/133.0",
    "Mozilla/5.0 (Linux; Android 13; SM-G991N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0 Mobile Safari/537.36;KAKAOTALK 2410860",
  ])("does not treat a person's browser as a crawler: %s", (agent) => {
    expect(htmlLimitedBots.test(agent.replace(/KAKAOTALK[ /]?\d[\d.]*/g, ""))).toBe(false);
    expect(isCrawlerUserAgent(agent)).toBe(false);
  });
  it("keeps self-canonicals distinct by language and drops tracking/filter/hash state", () => {
    expect(canonicalUrl("/?locale=en&utm_source=kakao&owned=1#start", "ko")).toBe("https://kyaa.io/?locale=ko");
    const meta = publicMetadata({ path: "/live/ifew", locale: "en", title: "ifew LIVE | kyaa", description: "Meet ifew." });
    expect(meta.alternates).toEqual({ canonical: "https://kyaa.io/live/ifew?locale=en", languages: { ...Object.fromEntries(APP_LOCALES.map(locale => [locale, `https://kyaa.io/live/ifew?locale=${locale}`])), "x-default": "https://kyaa.io/live/ifew?locale=en" } });
    expect(meta.openGraph).toMatchObject({ title: "ifew LIVE | kyaa", type: "website", siteName: "kyaa", url: "https://kyaa.io/live/ifew?locale=en", locale: "en_US", images: [{ url: DEFAULT_SHARE_IMAGE, width: 1200, height: 630, alt: "Kyaa. Every Fan Moment Counts." }] });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", images: [{ url: DEFAULT_SHARE_IMAGE }] });
  });
  it("allows large public search previews but keeps private metadata excluded", () => {
    expect(publicMetadata({ path: "/guide", locale: "ko", title: "Guide", description: "Guide" }).robots).toEqual({ index: true, follow: true, "max-image-preview": "large" });
    expect(publicMetadata({ path: "/my", locale: "ko", title: "Private", description: "Private" }).robots).toEqual({ index: false, follow: false });
  });
  it("excludes dev search indexing while retaining production canonicals", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dev.kyaa.io");
    try {
      const meta = publicMetadata({ path: "/", locale: "ko", ...pageCopy.home.ko });
      expect(meta.robots).toEqual({ index: false, follow: false });
      expect(meta.alternates?.canonical).toBe("https://kyaa.io/?locale=ko");
    } finally { vi.unstubAllEnvs(); }
  });
  it("does not advertise missing translations", () => {
    const meta = publicMetadata({ path: "/ifew", locale: "ko", locales: ["ko"], title: "이퓨", description: "이퓨 소식" });
    expect(meta.alternates?.languages).toEqual({ ko: "https://kyaa.io/ifew?locale=ko", "x-default": "https://kyaa.io/ifew?locale=ko" });
    expect(meta.openGraph).toMatchObject({ alternateLocale: [] });
  });
  it("provides localized primary-page titles and Open Graph locales for every app language", () => {
    expect(Object.keys(pageCopy.home).sort()).toEqual([...APP_LOCALES].sort());
    expect(Object.keys(pageCopy.live).sort()).toEqual([...APP_LOCALES].sort());
    expect(Object.keys(pageCopy.celebrities).sort()).toEqual([...APP_LOCALES].sort());
    for (const locale of APP_LOCALES) {
      expect(pageCopy.home[locale].title).toContain("Every Fan Moment Counts.");
      expect(pageCopy.home[locale].description).toContain("꺄");
      expect(communityCopy(locale).title).not.toHaveLength(0);
      expect(pageCopy.live[locale].title).not.toHaveLength(0);
      expect(pageCopy.celebrities[locale].title).not.toHaveLength(0);
      expect(publicMetadata({ path: "/", locale, ...pageCopy.home[locale] }).openGraph).toMatchObject({ locale: openGraphLocale(locale) });
    }
  });
  it("gives the Korean and English home pages different titles that say what kyaa is", () => {
    expect(pageCopy.home.ko.title).not.toBe(pageCopy.home.en.title);
    expect(pageCopy.home.ko.title).toContain("팬 플랫폼");
    expect(pageCopy.home.en.title).toContain("fan platform");
    expect(pageCopy.home.ko.title).toContain("꺄(Kyaa)");
  });
  it.each(["ko", "en"] as const)("gives each list page its own %s description, none equal to the home page's", (locale) => {
    const descriptions = [listPageDescriptions.events[locale], listPageDescriptions.notices[locale]];
    for (const description of descriptions) expect(description).not.toBe(pageCopy.home[locale].description);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    expect(listPageDescription("events", locale)).toBe(listPageDescriptions.events[locale]);
  });
  it("reads a list page's description in the English page's language for the ten other interface languages", () => {
    expect(listPageDescription("notices", "ja")).toBe(listPageDescriptions.notices.en);
  });
  it("names the fan page and lists only what it has", () => {
    expect(creatorPageTitle("엘리나", "ko")).toBe("엘리나 팬페이지 | kyaa");
    expect(creatorPageTitle("Elina", "en")).toBe("Elina fan page | kyaa");
    expect(creatorPageDescription({ summary: "가수입니다.", locale: "ko", live: false, raffles: false })).toBe("가수입니다. 팬페이지에서 팬 인증을 할 수 있어요.");
    expect(creatorPageDescription({ summary: "가수입니다.", locale: "ko", live: true, raffles: true })).toBe("가수입니다. 팬페이지에서 LIVE 일정 확인, 선물 응모, 팬 인증을 할 수 있어요.");
    expect(creatorPageDescription({ summary: "A singer", locale: "en", live: true, raffles: false })).toBe("A singer. On this fan page you can see the LIVE schedule and verify your fandom.");
    expect(creatorPageDescription({ summary: " ", locale: "en", live: false, raffles: false })).toBe("On this fan page you can verify your fandom.");
  });
  it.each([
    ["ko", "ko_KR"], ["en", "en_US"], ["ja", "ja_JP"],
    ["zh-Hans", "zh_CN"], ["zh-Hant", "zh_TW"], ["es", "es_ES"],
    ["id", "id_ID"], ["vi", "vi_VN"], ["th", "th_TH"],
    ["pt", "pt_PT"], ["fr", "fr_FR"],
  ] as const)("maps %s to the Open Graph locale %s", (locale, expected) => {
    expect(openGraphLocale(locale)).toBe(expected);
  });
  it("resizes approved public assets without changing their source or crop", () => {
    const source = "https://kyaa.io/public-assets/cms-assets/lives/ifew/banner.png";
    const url = new URL(shareImageUrl(source));
    expect(url.pathname).toBe("/_next/image");
    expect(url.searchParams.get("url")).toBe(source);
    expect(url.searchParams.get("w")).toBe("1200");
    expect(shareImageUrl("https://external.example/photo.jpg")).toBe("https://external.example/photo.jpg");
  });
  it.each(["/my", "/my/rewards/id/recipient", "/admin/login", "/passports/id", "/stamps/id", "/settings", "/notifications", "/onboarding/profile", "/c/ifew/verify/result", "/live/ifew/missions", "/live/ifew/survey"])("excludes private %s", (path) => {
    expect(isPrivatePath(path)).toBe(true);
  });
  it("keeps robots crawlable for noindex discovery, except the endless /login?returnTo address space, and lists the sitemap", () => {
    // /live/calendar months stay crawlable: a robots.txt block would keep the month pages that are already indexed in search.
    expect(robots()).toEqual({ rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/connect/", "/login"] }, sitemap: "https://kyaa.io/sitemap.xml" });
    expect(publicMetadata({ path: "/live/ifew-rehearsal", locale: "ko", title: "Rehearsal", description: "Rehearsal" }).robots).toEqual({ index: false, follow: false });
  });
});

describe("screens with no content of their own", () => {
  it.each(["/community", "/rankings", "/bias", "/benefits", "/open-app", "/c/elina", "/c/elina/leaderboard", "/c/elina/proofs", "/c/elina/lounge", "/live/ifew/suggestions", "/groups/invitations/abc"])("keeps %s out of search", (path) => {
    expect(isNoContentPath(path)).toBe(true);
    expect(publicMetadata({ path, locale: "ko", title: "t", description: "d" }).robots).toEqual({ index: false, follow: false });
  });
  it.each(["/", "/elina", "/c/elina/raffles", "/c/elina/notices/winners-2026", "/c/elina/community/11111111-1111-4111-8111-111111111111", "/bias/promotion", "/benefits/11111111-1111-4111-8111-111111111111", "/follow", "/live/ifew", "/guide", "/about"])("leaves %s as a content page", (path) => {
    expect(isNoContentPath(path)).toBe(false);
  });
  it("offers a LIVE to search only while it is a real event or has a replay", () => {
    const now = Date.parse("2026-11-21T00:00:00Z");
    const regular = { liveType: "recurring", startsAt: "2026-11-01T00:00:00Z", endsAt: null, replay: false };
    expect(isScheduleOnlyLive(regular, now)).toBe(true);
    expect(isScheduleOnlyLive({ ...regular, startsAt: "2026-11-23T00:00:00Z" }, now)).toBe(true);
    expect(isScheduleOnlyLive({ ...regular, replay: true }, now)).toBe(false);
    const general = { ...regular, liveType: "general" };
    expect(isScheduleOnlyLive({ ...general, startsAt: "2026-11-23T00:00:00Z" }, now)).toBe(false);
    expect(isScheduleOnlyLive({ ...general, startsAt: "2026-11-19T00:00:00Z", endsAt: "2026-11-20T12:00:00Z" }, now)).toBe(false);
    expect(isScheduleOnlyLive({ ...general, startsAt: "2026-11-18T00:00:00Z", endsAt: "2026-11-19T12:00:00Z" }, now)).toBe(true);
    expect(isScheduleOnlyLive({ ...general, startsAt: "2026-11-18T00:00:00Z", endsAt: "2026-11-19T12:00:00Z", replay: true }, now)).toBe(false);
  });
  it("keeps release-note notices out of search", () => {
    expect(isSearchableNoticeCategory("update")).toBe(false);
    for (const category of ["guide", "creator", "event"]) expect(isSearchableNoticeCategory(category)).toBe(true);
  });
  it("keeps a thin public page followable but unindexed", () => {
    expect(publicMetadata({ path: "/c/elina/raffles", locale: "ko", title: "t", description: "d", indexable: false }).robots).toEqual({ index: false, follow: true });
  });
  it("names the English page as canonical when only the menus are in another language", () => {
    const metadata = contentPageMetadata({ path: "/notices", locale: "ja", title: "t", description: "d" });
    expect(metadata.alternates).toEqual({ canonical: "https://kyaa.io/notices?locale=en", languages: { ko: "https://kyaa.io/notices?locale=ko", en: "https://kyaa.io/notices?locale=en", "x-default": "https://kyaa.io/notices?locale=en" } });
    expect(contentPageMetadata({ path: "/notices", locale: "ko", title: "t", description: "d" }).alternates?.canonical).toBe("https://kyaa.io/notices?locale=ko");
  });
});

describe("Mongolian pages", () => {
  it("names the English page as canonical and offers no Mongolian alternate while the page has no Mongolian text", () => {
    const metadata = translatedPageMetadata({ path: "/pages/partners", locale: "mn", title: "t", description: "d" });
    expect(metadata.alternates?.canonical).toBe("https://kyaa.io/pages/partners?locale=en");
    expect(metadata.alternates?.languages).not.toHaveProperty("mn");
    expect(translatedPageMetadata({ path: "/pages/partners", locale: "ja", title: "t", description: "d" }).alternates?.canonical).toBe("https://kyaa.io/pages/partners?locale=ja");
  });
  it("names the Mongolian page as its own canonical once the page has Mongolian text", () => {
    const metadata = translatedPageMetadata({ path: "/guide", locale: "mn", title: "t", description: "d" });
    expect(metadata.alternates?.canonical).toBe("https://kyaa.io/guide?locale=mn");
    expect(metadata.alternates?.languages).toHaveProperty("mn", "https://kyaa.io/guide?locale=mn");
  });
  // Pages give Mongolian the English text through `get mn() { return this.en; }` or a catalog without an `mn` key.
  // When one gets its own Mongolian text this fails until the path joins MONGOLIAN_TRANSLATED_PATHS (sitemap and hreflang follow).
  it("lists exactly the pages that have their own Mongolian text", async () => {
    const [{ serviceGuideContent }, { businessPageContent }, { fanmeetingContent }, onchain, jjinfan] = await Promise.all([
      import("@/components/service-guide/content"), import("@/components/business-inquiries/content"), import("@/components/us-fanmeetings/content"),
      import("@/i18n/catalogs/components__onchain__onchain-public-page"), import("@/i18n/catalogs/features__dukjil-guide__ui__guide-copy"),
    ]);
    const differs = (content: { mn: unknown; en: unknown }) => JSON.stringify(content.mn) !== JSON.stringify(content.en);
    const hasMongolian = (catalog: Record<string, object>) => Object.values(catalog).some(message => "mn" in message);
    const translated: Record<string, boolean> = {
      "/guide": differs(serviceGuideContent), "/pages/creator-onboarding": differs(businessPageContent.creator), "/pages/partners": differs(businessPageContent.partner),
      "/pages/us-fanmeetings": differs(fanmeetingContent), "/pages/onchain": hasMongolian(onchain.messages), "/guide/jjinfan": hasMongolian(jjinfan.messages),
    };
    expect(Object.keys(translated).sort()).toEqual([...TRANSLATED_PUBLIC_PATHS].sort());
    expect(Object.entries(translated).filter(([, has]) => has).map(([path]) => path).sort()).toEqual([...MONGOLIAN_TRANSLATED_PATHS].sort());
  });
});

describe("sitemap URL inclusion", () => {
  it("deduplicates, excludes personal/rehearsal URLs, includes ended URLs and only real language pairs", () => {
    const map = buildSitemap([
      { path: "/ifew", locale: "ko" }, { path: "/ifew", locale: "en" }, { path: "/ifew", locale: "ko" },
      { path: "/live/ended-event", locale: "ko" }, { path: "/live/ifew-rehearsal", locale: "ko" },
      { path: "/notices/creator-wena-open", locale: "ko" }, { path: "/notices/creator-wena-open", locale: "en" },
      { path: "/ifew?tab=calendar&month=2026-11", locale: "ko" },
      { path: "/live/ended-event/suggestions", locale: "en" },
      { path: "/my", locale: "ko" }, { path: "/c/ifew/verify", locale: "ko" },
    ]);
    expect(map.some(({ url }) => /creator-wena-open|tab=calendar|suggestions/.test(url))).toBe(false);
    // Ten Korean/English content pages (nine fixed and the directory), six pages translated into every language (two of them also into Mongolian), and three content rows.
    expect(map).toHaveLength(10 * 2 + 6 * (APP_LOCALES.length - 1) + MONGOLIAN_TRANSLATED_PATHS.length + 3);
    expect(map.some(({ url }) => url === "https://kyaa.io/?locale=ja" || url === "https://kyaa.io/pages/groups?locale=ja")).toBe(false);
    expect(map.some(({ url }) => url.includes("/celebrities"))).toBe(false);
    for (const path of ["/about", "/notices", "/events", "/privacy", "/terms", "/pricing", "/refund"]) expect(map.find(({ url }) => url === `https://kyaa.io${path}?locale=ko`)?.alternates?.languages).toEqual({ ko: `https://kyaa.io${path}?locale=ko`, en: `https://kyaa.io${path}?locale=en`, "x-default": `https://kyaa.io${path}?locale=en` });
    expect(new Set(map.map(({ url }) => url)).size).toBe(map.length);
    expect(map.some(({ url }) => url.includes("/pages/elina-fan-guide"))).toBe(false);
    expect(map.some(({ url }) => url === "https://kyaa.io/guide?locale=ko")).toBe(true);
    expect(map.some(({ url }) => url === "https://kyaa.io/guide?locale=en")).toBe(true);
    expect(map.some(({ url }) => url === "https://kyaa.io/guide?locale=ru")).toBe(true);
    expect(map.filter(({ url }) => url.endsWith("?locale=mn")).map(({ url }) => url).sort()).toEqual(MONGOLIAN_TRANSLATED_PATHS.map(path => `https://kyaa.io${path}?locale=mn`).sort());
    expect(map.find(({ url }) => url === "https://kyaa.io/guide?locale=ko")?.alternates?.languages).toHaveProperty("mn");
    expect(map.some(({ url }) => url === "https://kyaa.io/pages/groups?locale=ko")).toBe(true);
    expect(map.some(({ url }) => url === "https://kyaa.io/pages/groups?locale=en")).toBe(true);
    expect(map.some(({ url }) => url === "https://kyaa.io/pages/onchain?locale=ko")).toBe(true);
    expect(map.some(({ url }) => url === "https://kyaa.io/pages/onchain?locale=en")).toBe(true);
    expect(map.some(({ url }) => /rehearsal|\/my|\/verify/.test(url))).toBe(false);
    expect(map.find(({ url }) => url.includes("ended-event"))?.alternates?.languages).toEqual({ ko: "https://kyaa.io/live/ended-event?locale=ko", "x-default": "https://kyaa.io/live/ended-event?locale=ko" });
    expect(map.every(({ url }) => APP_LOCALES.some(locale => url.endsWith(`?locale=${locale}`)))).toBe(true);
  });
});

describe("sitemap lastmod and x-default", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const id = "11111111-1111-4111-8111-111111111111";
  const map = buildSitemap([
    { path: "/notices/guide-start", locale: "ko", lastModified: "2026-12-20T05:12:33.123456+00:00" },
    { path: "/notices/guide-start", locale: "en", lastModified: "2026-12-21T01:00:00Z" },
    { path: "/notices/future-dated", locale: "ko", lastModified: "2027-01-01T00:00:00Z" },
    { path: "/notices/not-a-date", locale: "ko", lastModified: "yesterday" },
    { path: "/notices/no-date", locale: "ko", lastModified: null },
    { path: "/elina", locale: "en", lastModified: "2026-12-10T00:00:00Z" },
    { path: "/elina", locale: "en", lastModified: "2026-12-12T00:00:00Z" },
    { path: `/c/artist/raffles/${id}`, locale: "ko", lastModified: "2026-12-01T09:00:00Z" },
  ], "/pages/groups", now);
  const entry = (url: string) => map.find((page) => page.url === url);

  it("dates a page by its own change time, as an ISO string", () => {
    expect(entry("https://kyaa.io/notices/guide-start?locale=ko")?.lastModified).toBe("2026-12-20T05:12:33.123Z");
    expect(entry("https://kyaa.io/notices/guide-start?locale=en")?.lastModified).toBe("2026-12-21T01:00:00.000Z");
    expect(entry("https://kyaa.io/elina?locale=en")?.lastModified).toBe("2026-12-12T00:00:00.000Z");
    expect(entry(`https://kyaa.io/c/artist/raffles/${id}?locale=ko`)?.lastModified).toBe("2026-12-01T09:00:00.000Z");
  });

  it("leaves lastmod out for static pages and for dates that are missing, malformed or in the future", () => {
    for (const url of ["https://kyaa.io/notices/future-dated?locale=ko", "https://kyaa.io/notices/not-a-date?locale=ko", "https://kyaa.io/notices/no-date?locale=ko", "https://kyaa.io/about?locale=en", "https://kyaa.io/guide?locale=ja", "https://kyaa.io/?locale=ko"]) {
      expect(entry(url), url).toBeDefined();
      expect(entry(url)).not.toHaveProperty("lastModified");
    }
    expect(map.filter((page) => page.lastModified).every((page) => Date.parse(String(page.lastModified)) <= now)).toBe(true);
  });

  it("gives every language group exactly one x-default that is one of the group's own addresses", () => {
    const groups = new Map<string, typeof map>();
    for (const page of map) groups.set(JSON.stringify(page.alternates?.languages), [...(groups.get(JSON.stringify(page.alternates?.languages)) ?? []), page]);
    for (const [, pages] of groups) {
      const languages = pages[0]!.alternates!.languages as Record<string, string>;
      const defaults = Object.keys(languages).filter((key) => key === "x-default");
      expect(defaults).toHaveLength(1);
      const { "x-default": fallback, ...translations } = languages;
      expect(Object.values(translations)).toContain(fallback);
      expect(pages.map((page) => page.url).sort()).toEqual(Object.values(translations).sort());
    }
    expect(entry("https://kyaa.io/guide?locale=ru")?.alternates?.languages).toMatchObject({ "x-default": "https://kyaa.io/guide?locale=en" });
    expect(entry("https://kyaa.io/notices/no-date?locale=ko")?.alternates?.languages).toMatchObject({ "x-default": "https://kyaa.io/notices/no-date?locale=ko" });
  });
});

it("accepts only public raffle catalog/detail paths with their actual language pairs", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const map = buildSitemap([
    { path: "/c/artist/raffles", locale: "ko" },
    { path: "/c/artist/raffles", locale: "en" },
    { path: `/c/artist/raffles/${id}`, locale: "ko" },
    { path: "/c/artist/raffles/not-an-id", locale: "ko" },
    { path: "/c/artist-rehearsal/raffles", locale: "ko" },
    { path: `/c/artist/raffles/${id}/result`, locale: "ko" },
  ]);
  const raffles = map.filter(page => page.url.includes("/raffles"));
  expect(raffles).toHaveLength(3);
  expect(raffles.find(page => page.url.includes(id))?.alternates?.languages).toEqual({ ko: `https://kyaa.io/c/artist/raffles/${id}?locale=ko`, "x-default": `https://kyaa.io/c/artist/raffles/${id}?locale=ko` });
});

describe("llms.txt fan page list", () => {
  const text = llmsText(Date.parse("2026-12-01T00:00:00+09:00"), false);
  it("points at the directory the sitemap offers and copies no creator address that could drift from the sitemap's public set", () => {
    const sitemap = new Set(buildSitemap([{ path: "/elina", locale: "en" }]).map(entry => entry.url));
    const links = [...text.matchAll(/\]\((https:\/\/kyaa\.io[^)]*)\)/g)].map(match => new URL(match[1]!));
    const fanPages = text.match(/- \[Fan pages\]\(([^)]+)\)/)![1]!;
    expect(sitemap.has(fanPages)).toBe(true);
    expect(links.map(link => link.pathname)).not.toContain("/celebrities");
    const fixed = new Set(["/", "/guide", "/sitemap.xml", "/pages/groups", "/live/calendar"]);
    expect(links.filter(link => !fixed.has(link.pathname)).map(link => link.href)).toEqual([]);
    expect(text).toContain("https://kyaa.io/sitemap.xml");
  });
});
