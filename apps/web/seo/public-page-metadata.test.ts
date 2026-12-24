import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ creator: vi.fn(), live: vi.fn(), raffles: vi.fn(), benefit: vi.fn(), primaryLives: vi.fn(), notice: vi.fn() }));
vi.mock("@/server/seo/public-content", () => ({ loadSeoCreator: mocks.creator, loadSeoLive: mocks.live, loadSeoRaffles: mocks.raffles, loadSeoBenefit: mocks.benefit }));
vi.mock("@/server/content/published-content-repository", () => ({ createPublishedContentRepositoryFromEnvironment: () => ({ listPrimaryLives: mocks.primaryLives }) }));
vi.mock("@/server/home-notice/home-notice-dependencies", () => ({ createPublicHomeNoticeRepository: () => ({ findPublished: mocks.notice }), addViewLinkCards: vi.fn() }));
vi.mock("@/server/g4/benefit-repository", () => ({ createBenefitRepositoryFromEnvironment: () => ({ find: mocks.benefit }) }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({}) }));
vi.mock("@/components/celebrity-fan-page", () => ({ CelebrityFanPage: () => null }));
vi.mock("@/features/live/ui/live-event-screen", () => ({ LiveEventScreen: () => null }));
vi.mock("@/features/benefit/ui/creator-raffles-screen", () => ({ CreatorRafflesScreen: () => null }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not-found"); } }));

import { generateMetadata as creatorMetadata } from "@/app/[slug]/(page)/page";
import { generateMetadata as liveMetadata } from "@/app/live/[slug]/page";
import * as raffleList from "@/app/c/[slug]/raffles/page";
import * as raffleDetail from "@/app/c/[slug]/raffles/[benefitId]/page";
import { generateMetadata as noticeMetadata } from "@/app/notices/[slug]/page";
import { generateMetadata as noticesMetadata } from "@/app/notices/page";
import { generateMetadata as eventsMetadata } from "@/app/events/page";
import { generateMetadata as aboutMetadata } from "@/app/about/page";
import { pageCopy } from "@/seo/metadata";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.creator.mockResolvedValue({ name: "Elina", summary: "Creator news", image: { url: "/creator.png", alt: "Elina" } });
  mocks.live.mockResolvedValue({ live: { title: "Fan LIVE", description: "Watch together", startsAt: "2026-10-18T12:00:00Z", celebrity: { name: "Elina" }, heroImage: { url: "/live.png", alt: "LIVE" }, watch: { provider: "youtube" } } });
  mocks.raffles.mockResolvedValue({ raffles: [{ benefitId: "gift-id", title: "Fan gift", summary: "A gift for fans", imageUrl: "/gift.png" }] });
  mocks.benefit.mockResolvedValue({ deliveryLabel: "On site" });
  mocks.primaryLives.mockResolvedValue([]);
  mocks.notice.mockResolvedValue({ slug: "hello", category: "guide", title: "공지 제목", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "공지 본문의 첫 문단이에요." }] }] } });
});

describe("search titles and descriptions of the public pages", () => {
  const search = (locale: string) => Promise.resolve({ locale });

  it("names the fan page, and lists a LIVE and gifts only when the page has them", async () => {
    mocks.creator.mockResolvedValue({ name: "엘리나", summary: "가수이자 크리에이터입니다.", image: { url: "/creator.png", alt: "엘리나" } });
    mocks.raffles.mockResolvedValue({ raffles: [] });
    const bare = await creatorMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: search("ko") });
    expect(bare.title).toBe("엘리나 팬페이지 | kyaa");
    expect(bare.description).toBe("가수이자 크리에이터입니다. 팬페이지에서 팬 인증을 할 수 있어요.");
    expect(bare.openGraph?.title).toBe("엘리나 팬페이지 | kyaa");
    mocks.primaryLives.mockResolvedValue([{ celebritySlug: "elina" }, { celebritySlug: "other" }]);
    mocks.raffles.mockResolvedValue({ raffles: [{ benefitId: "ended-id", status: "closed", entryOpensAt: null, entryClosesAt: "2020-01-01T00:00:00Z" }, { benefitId: "gift-id", status: "open", entryOpensAt: null, entryClosesAt: null }] });
    const full = await creatorMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: search("ko") });
    expect(full.description).toBe("가수이자 크리에이터입니다. 팬페이지에서 LIVE 일정 확인, 선물 응모, 팬 인증을 할 수 있어요.");
    mocks.raffles.mockResolvedValue({ raffles: [{ benefitId: "ended-id", status: "closed", entryOpensAt: null, entryClosesAt: "2020-01-01T00:00:00Z" }] });
    const endedOnly = await creatorMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: search("ko") });
    expect(endedOnly.description).not.toContain("선물 응모");
    mocks.primaryLives.mockResolvedValue([{ celebritySlug: "other" }]);
    const otherLive = await creatorMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: search("ko") });
    expect(otherLive.description).not.toContain("LIVE");
  });

  it("leaves the LIVE and gift part out when their reads fail", async () => {
    mocks.primaryLives.mockRejectedValue(new Error("down"));
    mocks.raffles.mockRejectedValue(new Error("down"));
    const metadata = await creatorMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: search("en") });
    expect(metadata.title).toBe("Elina fan page | kyaa");
    expect(metadata.description).toBe("Creator news. On this fan page you can verify your fandom.");
  });

  it.each(["ko", "en"] as const)("gives the events, notices and about lists their own %s description, none equal to the home page's", async (locale) => {
    const lists = await Promise.all([eventsMetadata({ searchParams: search(locale) }), noticesMetadata({ searchParams: search(locale) }), aboutMetadata({ searchParams: search(locale) })]);
    const descriptions = lists.map((metadata) => metadata.description);
    for (const description of descriptions) expect(description).not.toBe(pageCopy.home[locale].description);
    expect(new Set(descriptions).size).toBe(3);
    for (const [index, metadata] of lists.entries()) {
      expect(metadata.openGraph?.description).toBe(descriptions[index]);
      expect((metadata.description ?? "").length).toBeGreaterThan(20);
    }
  });

  it("describes a notice by its first paragraph, not by its title", async () => {
    const metadata = await noticeMetadata({ params: Promise.resolve({ slug: "hello" }), searchParams: search("ko") });
    expect(metadata.title).toBe("공지 제목 | kyaa");
    expect(metadata.description).toBe("공지 본문의 첫 문단이에요.");
    expect(metadata.description).not.toBe("공지 제목");
  });

  it("falls back to the notice list description when the notice has no paragraph or is missing", async () => {
    mocks.notice.mockResolvedValue({ slug: "hello", category: "guide", title: "공지 제목", body: { type: "doc", content: [{ type: "image", attrs: {} }] } });
    const noText = await noticeMetadata({ params: Promise.resolve({ slug: "hello" }), searchParams: search("ko") });
    mocks.notice.mockResolvedValue(null);
    const missing = await noticeMetadata({ params: Promise.resolve({ slug: "hello" }), searchParams: search("ko") });
    for (const metadata of [noText, missing]) expect(metadata.description).toBe((await noticesMetadata({ searchParams: search("ko") })).description);
  });
});

describe("public detail search metadata", () => {
  it("uses Changha's designated sharing portrait independently of the hero photo", async () => {
    for (const source of [
      "/images/guest-home/changha-card.jpg",
      "/future-changha.jpg",
    ]) {
      mocks.creator.mockResolvedValue({ name: "창하", summary: "창하 소식", image: { url: source, alt: "창하", position: "center" } });
      const metadata = await creatorMetadata({ params: Promise.resolve({ slug: "changha" }), searchParams: Promise.resolve({ locale: "ko" }) });
      expect(JSON.stringify(metadata.openGraph)).toContain(encodeURIComponent("/images/celebrities/changha/profile-autumn-sharp-20261113.webp"));
    }
  });

  it.each([creatorMetadata, liveMetadata])("canonicalizes fallback content to its actual English translation", async (generate) => {
    const metadata = await generate({ params: Promise.resolve({ slug: "elina" }), searchParams: Promise.resolve({ locale: "ja" }) });
    expect(metadata.alternates?.canonical).toMatch(/\?locale=en$/);
    expect(metadata.openGraph).toMatchObject({ locale: "en_US" });
    expect(Object.values(metadata.alternates?.languages ?? {})).toContain(metadata.alternates?.canonical);
  });

  it("shares the requested public gift, rather than the site's default card", async () => {
    const metadata = await raffleDetail.generateMetadata({ params: Promise.resolve({ slug: "elina", benefitId: "gift-id" }), searchParams: Promise.resolve({ locale: "ja" }) });
    expect(metadata.title).toBe("Fan gift | Elina | kyaa");
    expect(metadata.description).toBe("A gift for fans");
    expect(metadata.alternates?.canonical).toBe("https://kyaa.io/c/elina/raffles/gift-id?locale=en");
    expect(metadata.openGraph).toMatchObject({ images: [{ alt: "Fan gift" }] });
  });

  it("gives the public gift catalog its own canonical URL", async () => {
    const metadata = await raffleList.generateMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: Promise.resolve({ locale: "ko" }) });
    expect(metadata.title).toBe("Elina의 선물 | kyaa");
    expect(metadata.alternates?.canonical).toBe("https://kyaa.io/c/elina/raffles?locale=ko");
  });

  it("does not generate cards for missing or unpublished gifts", async () => {
    mocks.raffles.mockResolvedValue({ raffles: [] });
    await expect(raffleDetail.generateMetadata({ params: Promise.resolve({ slug: "elina", benefitId: "missing" }), searchParams: Promise.resolve({ locale: "ko" }) })).rejects.toThrow("not-found");
  });

  it("does not publish a teaser's metadata when its benefit detail is unavailable", async () => {
    mocks.benefit.mockResolvedValue(null);
    await expect(raffleDetail.generateMetadata({ params: Promise.resolve({ slug: "elina", benefitId: "gift-id" }), searchParams: Promise.resolve({ locale: "ko" }) })).rejects.toThrow("not-found");
  });

  it("omits an alternate whose gift detail has no published translation", async () => {
    mocks.benefit.mockImplementation(async (_id, locale) => locale === "ko" ? {} : null);
    const metadata = await raffleDetail.generateMetadata({ params: Promise.resolve({ slug: "elina", benefitId: "gift-id" }), searchParams: Promise.resolve({ locale: "ko" }) });
    expect(metadata.alternates?.languages).toEqual({ ko: "https://kyaa.io/c/elina/raffles/gift-id?locale=ko", "x-default": "https://kyaa.io/c/elina/raffles/gift-id?locale=ko" });
  });
});
