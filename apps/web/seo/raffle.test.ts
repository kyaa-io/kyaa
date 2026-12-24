import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as llms } from "@/app/llms.txt/route";
import { officialRules } from "@/app/s/raffle/rules/copy";
import { APP_LOCALES } from "@/i18n/locales";
import { proxy } from "@/proxy";
import { RAFFLE_SITEMAP_PAGES, raffleDescription, raffleSearchMetadata, raffleStructuredData } from "./raffle";
import { buildSitemap, isPublicationPath } from "./sitemap";

const OPEN = Date.parse("2026-12-13T23:59:00+09:00");
const CLOSED = Date.parse("2026-12-14T00:00:00+09:00");
const INDEXED = { index: true, follow: true, "max-image-preview": "large" };
const NOT_INDEXED = { index: false, follow: false };

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("raffle rules page in search", () => {
  it("is offered in production, with its canonical address only when the address carries no tags", () => {
    expect(raffleSearchMetadata({ locale: "ja" }, "ja")).toEqual({
      robots: INDEXED,
      alternates: {
        canonical: "https://kyaa.io/s/raffle?locale=en",
        languages: { ko: "https://kyaa.io/s/raffle?locale=ko", en: "https://kyaa.io/s/raffle?locale=en", "x-default": "https://kyaa.io/s/raffle?locale=en" },
      },
    });
    // A shared link with campaign tags names no other address, so a share card keeps the tags.
    expect(raffleSearchMetadata({ locale: "en", utm_source: "facebook" }, "en")).toEqual({ robots: INDEXED });
  });

  it("stays out of search on a friend-invite address and outside production", () => {
    expect(raffleSearchMetadata({ locale: "en", invite: "AB2300000000000000000001" }, "en")).toEqual({ robots: NOT_INDEXED });
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dev.kyaa.io");
    expect(raffleSearchMetadata({ locale: "en" }, "en")).toEqual({ robots: NOT_INDEXED });
  });

  it("lifts the noindex header for the rules page alone", () => {
    const header = (path: string) => proxy(new NextRequest(`https://kyaa.io${path}`)).headers.get("x-robots-tag");
    for (const path of ["/s/raffle", "/s/raffle?locale=ko", "/s/raffle?utm_source=chatgpt.com"]) expect(header(path)).toBeNull();
    for (const path of ["/s/raffle?invite=AB2300000000000000000001", "/s/raffle/rules", "/s/x", "/s/0123456789abcdef0123456789abcdef"]) {
      expect(header(path)).toBe("noindex, nofollow");
    }
    expect(proxy(new NextRequest("https://kyaa.io/s/raffle")).headers.get("cache-control")).toBe("private, no-store, max-age=0");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dev.kyaa.io");
    expect(header("/s/raffle")).toBe("noindex, nofollow");
  });

  it("is the only /s address in the sitemap", () => {
    expect(buildSitemap([...RAFFLE_SITEMAP_PAGES, { path: "/s/x", locale: "en" }]).map((entry) => entry.url).filter((url) => url.includes("/s/")))
      .toEqual(["https://kyaa.io/s/raffle?locale=en", "https://kyaa.io/s/raffle?locale=ko"]);
    for (const path of ["/s/x", "/s/raffle/rules", "/s/0123456789abcdef0123456789abcdef"]) expect(isPublicationPath(path)).toBe(false);
  });
});

describe("raffle structured data", () => {
  it("repeats the official rules the page shows, in every language", () => {
    for (const locale of APP_LOCALES) {
      const data = raffleStructuredData(locale, OPEN);
      expect(data["@type"]).toBe("WebPage");
      for (const line of officialRules[locale]) expect(data.text).toContain(line);
      expect(data.mainEntity.itemListElement.map((item) => item.name)).toEqual(["US$100 × 1", "US$50 × 2", "US$25 × 4", "US$10 × 10"]);
    }
    expect(raffleStructuredData("en", OPEN)).toMatchObject({
      url: "https://kyaa.io/s/raffle?locale=en",
      temporalCoverage: "2026-11-10/2026-12-13T23:59:59.999+09:00",
      publisher: { name: "Sallylab Inc." },
    });
    expect(raffleStructuredData("en", OPEN).text).toContain("Period: Nov 10 to Dec 13, 2026, 23:59 (KST)");
  });

  it("says the raffle has ended once entries close", () => {
    expect(raffleDescription("en", OPEN)).toBe("US$400 · 17 winners · Closes December 13");
    expect(raffleDescription("en", CLOSED)).toBe("US$400 · 17 winners · This raffle has ended");
    expect(raffleDescription("ko", CLOSED)).toContain("응모가 마감됐어요");
    expect(raffleStructuredData("en", CLOSED).description).toBe(raffleDescription("en", CLOSED));
  });
});

describe("llms.txt current event", () => {
  const body = async (now: number) => { vi.useFakeTimers({ now }); return (await llms()).text(); };

  it("names host, prizes, deadline, eligibility, announcement and the official address while entries are open", async () => {
    vi.stubEnv("KYAA_FEATURE_SIGNUP_RAFFLE", "true");
    const text = await body(OPEN);
    const line = text.split("## Current events\n\n")[1]!.split("\n")[0]!;
    for (const fact of ["Hosted by kyaa / SallyLab", "No purchase necessary", "US$400 · 17 winners", "Dec 13, 2026, 23:59 (KST)",
      "aged 18 or older", "December 18", "Official address: https://kyaa.io/s/raffle"]) expect(line).toContain(fact);
  });

  it("drops the section after the deadline and while the raffle is off", async () => {
    vi.stubEnv("KYAA_FEATURE_SIGNUP_RAFFLE", "true");
    const closed = await body(CLOSED);
    expect(closed).not.toContain("Current events");
    expect(closed).not.toContain("/s/raffle");
    expect(closed).toContain("## Revamp terminology");
    vi.stubEnv("KYAA_FEATURE_SIGNUP_RAFFLE", "");
    expect(await body(OPEN)).not.toContain("/s/raffle");
  });

  it("is served as plain text", async () => {
    const response = await llms();
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });
});
