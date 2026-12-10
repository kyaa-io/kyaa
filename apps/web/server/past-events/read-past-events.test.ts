import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { PAST_EVENT_METRICS, PAST_EVENTS, pastEventsResponseSchema, SERVER_COUNTED_EVENTS, SHOWCASE_SHORTS, SPONSOR_BRANDS } from "@/features/past-events/domain";
import { pastEventMetricParts, pastEventTitle, pastEventsText, sponsorBrandLine, sponsorBrandRole } from "@/features/past-events/copy";
import { followEventPath } from "@/app/follow/follow-event";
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
    "kyaa-wave": null, "kyaa-wave-fanpage": null, "fanpage-likes": null, "signup-raffle": null,
  });
});

it("제보 199410: 서버가 세는 행사 목록은 공지 화면이 수치를 고르는 목록과 같다", async () => {
  source.stats = { banksyCampaignIds: [], counts: { elinaBanksy: 1, runmusic: 1, waveFanpage: 1, xOpen: 1, fanpageLikes: 1 } };
  const result = await readPastEvents("ko", new Date());
  expect(result.events.filter(event => event.count).map(event => event.key).sort()).toEqual([...SERVER_COUNTED_EVENTS].sort());
});

it("marks an event live until its last day in Korea ends and done after", async () => {
  const status = async (iso: string) => Object.fromEntries((await readPastEvents("ko", new Date(iso))).events.map(event => [event.key, event.status]));
  // 12/13 23:59 KST = 12/13 14:59 UTC: 신규 가입 래플은 아직 진행 중이고, 12/14 00:00 KST 부터 완료.
  expect(await status("2026-12-13T14:59:00Z")).toMatchObject({ "signup-raffle": "live", runmusic: "done", "elina-banksy": "done" });
  expect(await status("2026-12-13T15:00:00Z")).toMatchObject({ "signup-raffle": "done" });
});

it("links the notice that is published here and falls back to the event screen", async () => {
  const result = await readPastEvents("ko", new Date());
  const hrefs = Object.fromEntries(result.events.map(event => [event.key, event.href]));
  expect(hrefs.runmusic).toBe("/notices/runmusic-winner-notice");
  expect(hrefs["elina-banksy"]).toBe("/pages/elina-fan-guide");
});

it("제보 199410: 공지가 없을 때 여는 행사 화면은 모두 실제로 있는 화면이다", async () => {
  source.published = [];
  const result = await readPastEvents("ko", new Date());
  const hrefs = Object.fromEntries(result.events.map(event => [event.key, event.href]));
  // X 오픈은 `/follow` 화면이다. 참여 기록 이름 `/x-opening-1116`은 화면이 없어 404였다.
  expect(hrefs["x-open"]).toBe(followEventPath);
  for (const [key, href] of Object.entries(hrefs)) {
    // 팬페이지 주소(`/kyaa-wave-fanpage`)만 `app/[slug]`가 받고, 나머지는 같은 이름의 화면 파일이 있어야 한다.
    const page = href === "/kyaa-wave-fanpage" ? "[slug]/(page)/page.tsx" : `${href.slice(1)}/page.tsx`;
    expect(existsSync(join(process.cwd(), "app", page)), `${key} → ${href}`).toBe(true);
  }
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
    for (const event of PAST_EVENTS) expect(pastEventTitle(locale, event.key)).toBeTruthy();
    for (const key of ["past", "done", "live", "shorts", "brands", "inquire", "ad", "loadError", "retry", "showLess", "instagramAsOf"] as const) expect(pastEventsText(locale, key)).toBeTruthy();
    for (const kind of PAST_EVENT_METRICS) expect(pastEventMetricParts(locale, kind).join("").trim()).toBeTruthy();
    for (const role of ["prize", "appeared"] as const) expect(sponsorBrandRole(locale, role, "X")).toContain("X");
    for (const brand of SPONSOR_BRANDS) if (brand.role === "advertiser") expect(sponsorBrandLine(locale, brand.key)).toBeTruthy();
  }
  for (const image of [...PAST_EVENTS.flatMap(event => event.images.map(item => item.src)), ...SHOWCASE_SHORTS.map(short => short.image), ...SPONSOR_BRANDS.map(brand => brand.logo)]) {
    expect(existsSync(join(process.cwd(), "public", image)), image).toBe(true);
  }
});
