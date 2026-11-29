import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { BRAND_VIDEOS, PAST_EVENTS, pastEventsResponseSchema } from "@/features/past-events/domain";
import { brandVideoTitle, pastEventDetail, pastEventMetricText, pastEventTitle, pastEventsText } from "@/features/past-events/copy";
import { APP_LOCALES } from "@/i18n/locales";
import { readPastDrawArchive } from "@/server/raffle/past-draw-archive";
import { readPastEvents } from "./read-past-events";
import sqlOutput from "./fixtures/read_public_past_event_stats.sql-output.json";

const source = vi.hoisted(() => ({ stats: null as unknown, error: null as unknown, published: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/home-notice/home-notice-dependencies", () => ({
  createPublicHomeNoticeRepository: () => ({ findPublished: async (_locale: string, slug: string) => source.published.includes(slug) ? { slug } : null }),
}));
vi.mock("@/server/raffle/past-draw-archive", () => ({
  archiveDatabase: () => ({ rpc: async () => ({ data: source.stats, error: source.error }) }),
  readPastDrawArchive: vi.fn(),
}));

const banksyCampaign = "10000000-0000-4000-8000-000000000001";
const draw = (key: string, sourceKind: "live_campaign" | "runmusic" | "notice", resultPath: string | null = null) =>
  ({ key, title: key, closesAt: "2026-10-07T09:00:00Z", image: null, resultPath, sourceKind });

beforeEach(() => {
  source.error = null;
  source.published = ["runmusic-winner-notice"];
  source.stats = { banksyCampaignIds: [banksyCampaign], counts: { elinaBanksy: 298, runmusic: 187, waveFanpage: 0, xOpen: 12, fanpageLikes: 0 } };
  vi.mocked(readPastDrawArchive).mockResolvedValue([
    draw(`campaign-${banksyCampaign}`, "live_campaign"),
    draw("archive-runmusic", "runmusic"),
    draw("archive-winners", "notice", "/notices/event-runmusic-winners"),
    draw("campaign-other", "live_campaign"),
  ]);
});

it("sends only counted participants and keeps events without a count", async () => {
  const result = await readPastEvents("ko", new Date("2026-11-28T00:00:00Z"));
  expect(pastEventsResponseSchema.parse(result)).toEqual(result);
  expect(result.events.map(event => event.key)).toEqual(PAST_EVENTS.map(event => event.key));
  const counts = Object.fromEntries(result.events.map(event => [event.key, event.count]));
  expect(counts).toEqual({
    "elina-banksy": { kind: "entrants", value: 298 }, runmusic: { kind: "entrants", value: 187 }, "x-open": { kind: "likes", value: 12 },
    "kyaa-wave": null, "kyaa-wave-fanpage": null, "fanpage-likes": null,
  });
});

it("links the notice that is published here and falls back to the event screen", async () => {
  const result = await readPastEvents("ko", new Date());
  const hrefs = Object.fromEntries(result.events.map(event => [event.key, event.href]));
  expect(hrefs.runmusic).toBe("/notices/runmusic-winner-notice");
  expect(hrefs["elina-banksy"]).toBe("/pages/elina-fan-guide");
});

it("does not repeat draws the event cards already cover", async () => {
  const result = await readPastEvents("ko", new Date());
  expect(result.others.map(item => item.key)).toEqual(["campaign-other"]);
  expect(result.others[0]).not.toHaveProperty("sourceKind");
});

it("accepts the answer the database function really returns", async () => {
  // 임시 PostgreSQL(DEV 형태 비슈퍼 소유자 + FORCE RLS)에서 받은 실제 출력.
  source.stats = sqlOutput;
  const result = await readPastEvents("ko", new Date());
  expect(pastEventsResponseSchema.parse(result)).toEqual(result);
  expect(result.events.find(event => event.key === "elina-banksy")?.count).toEqual({ kind: "entrants", value: 3 });
});

it("fails instead of showing guessed numbers when the counts cannot be read", async () => {
  source.error = { code: "42883" };
  await expect(readPastEvents("ko", new Date())).rejects.toEqual({ code: "42883" });
});

it("has every event, video and label in all 13 languages with its artwork on disk", () => {
  for (const locale of APP_LOCALES) {
    for (const event of PAST_EVENTS) {
      expect(pastEventTitle(locale, event.key)).toBeTruthy();
      if (event.key !== "fanpage-likes") expect(pastEventDetail(locale, event.key)).toBeTruthy();
    }
    for (const video of BRAND_VIDEOS) expect(brandVideoTitle(locale, video.key)).toBeTruthy();
    for (const key of ["past", "viral", "partner", "adSlot", "inquire", "ad", "loadError", "retry", "showLess", "instagramAsOf"] as const) expect(pastEventsText(locale, key)).toBeTruthy();
    expect(pastEventMetricText(locale, "instagramLikes", 16000)).toContain("16K");
    expect(pastEventMetricText(locale, "entrants", 298)).toContain("298");
  }
  for (const image of [...PAST_EVENTS.map(event => event.art), ...BRAND_VIDEOS.map(video => video.image), "/images/past-events/ad-slot.webp"]) {
    expect(existsSync(join(process.cwd(), "public", image)), image).toBe(true);
  }
});
