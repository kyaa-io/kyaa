import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ unlisted: vi.fn(), find: vi.fn(), rpc: vi.fn(), unverified: vi.fn() }));
vi.mock("@/server/content/published-content-repository", () => ({ createPublishedContentRepositoryFromEnvironment: () => ({ findBySlug: mocks.find, listUnlistedSlugs: mocks.unlisted }) }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/server/rankings/unlisted-creators", () => ({ readUnverifiedCreators: mocks.unverified }));
vi.mock("@/server/g3/live-event-repository", () => ({}));
vi.mock("@/server/g4/benefit-repository", () => ({}));
vi.mock("@/server/raffle/raffle-dependencies", () => ({}));
vi.mock("@/server/config/env", () => ({}));

import { loadSeoConcert, offersCreatorStructuredData } from "./public-content";

const SCHEDULE_ID = "e9c10000-0000-4000-8000-000000000001";
/** The keys fan_web_schedule_json returns to a signed-out reader. */
const schedule = {
  id: SCHEDULE_ID, celebrityId: "e9c10000-0000-4000-8000-0000000000c1", celebritySlug: "ensemble-patchwork", celebrityName: "앙상블 패치워크",
  kind: "concert", title: "정기 연주회", description: "", startsAt: "2026-12-05T10:00:00+00:00", endsAt: "2026-12-05T12:00:00+00:00",
  timeZone: "Asia/Seoul", location: "리사이틀홀", participationInstructions: "", officialSourceUrl: "https://example.com/notice",
  status: "published", revision: 1, subscribed: null, detailHref: `/live/calendar/schedules/${SCHEDULE_ID}`,
};

beforeEach(() => {
  mocks.unlisted.mockResolvedValue(new Set(["hidden-creator"]));
  mocks.unverified.mockResolvedValue({ ids: new Set(), slugs: new Set(["fan-made"]) });
  mocks.find.mockImplementation(async (_locale: string, slug: string) => ({ slug, name: slug, roles: ["creator"] }));
  mocks.rpc.mockResolvedValue(schedule);
});

it("offers structured data only for pages the public directory and sitemap offer, and leaves unofficial and held pages out", async () => {
  expect(await offersCreatorStructuredData({ slug: "elina", roles: ["creator"] })).toBe(true);
  expect(await offersCreatorStructuredData({ slug: "hidden-creator", roles: ["creator"] })).toBe(false);
  expect(await offersCreatorStructuredData({ slug: "fan-made", roles: ["creator"], unverified: true })).toBe(false);
  expect(await offersCreatorStructuredData({ slug: "some-idol", roles: ["underground_idol"] })).toBe(false);
  expect(await offersCreatorStructuredData({ slug: "kyaa-wave-fanpage", roles: ["brand"] })).toBe(false);
  expect(await offersCreatorStructuredData({ slug: "p1-test-creator", roles: ["creator"] })).toBe(false);
  mocks.unlisted.mockRejectedValue(new Error("rpc"));
  expect(await offersCreatorStructuredData({ slug: "elina", roles: ["creator"] })).toBe(false);
});

it("reads the concert as a signed-out visitor and names the group that performs", async () => {
  expect(await loadSeoConcert(SCHEDULE_ID, "ja")).toMatchObject({
    "@type": "Event", inLanguage: "en", location: { name: "리사이틀홀" }, performer: { "@type": "MusicGroup" },
  });
  expect(mocks.rpc).toHaveBeenCalledWith("fan_web_get_schedule", { p_app_user_id: null, p_schedule_id: SCHEDULE_ID, p_locale: "en" });
});

it.each([
  ["a broadcast", { ...schedule, kind: "broadcast" }],
  ["a birthday", { ...schedule, kind: "birthday" }],
  ["a schedule that is not public", null],
  ["an unlisted creator's concert", { ...schedule, celebritySlug: "hidden-creator" }],
  ["an unofficial page's concert", { ...schedule, celebritySlug: "fan-made" }],
  ["a concert without a venue", { ...schedule, location: "" }],
])("adds no Event for %s", async (_name, row) => {
  mocks.rpc.mockResolvedValue(row);
  expect(await loadSeoConcert(SCHEDULE_ID, "ko")).toBeNull();
});

it("keeps the schedule page working when a read fails", async () => {
  mocks.rpc.mockRejectedValue(new Error("db"));
  await expect(loadSeoConcert(SCHEDULE_ID, "ko")).resolves.toBeNull();
});
