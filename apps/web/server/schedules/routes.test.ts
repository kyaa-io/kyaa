import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AuthError } from "@/features/auth/domain/auth-errors";
import { createParticipationHandler } from "./routes";
const owner = "10000000-0000-4000-8000-000000000001", id = "20000000-0000-4000-8000-000000000002";
const rpc = vi.fn(), authorize = vi.fn(async (value: string | null) => { if (value !== "Bearer valid") throw new AuthError("AUTHENTICATION_REQUIRED",401,"invalid"); return { appUserId: owner }; });
const authorizeAdmin = vi.fn(async (_authorization: string | null, _correlationId: string) => ({ appUserId: owner, allowlistId: id, role: "operator" as "operator" | "viewer", email: "admin@example.test" }));
const run = createParticipationHandler({ rpc, authorize, authorizeAdmin });
const request = (path: string, body?: unknown, authenticated = false, method = body === undefined ? "GET" : "POST") => new Request(`https://byus.example${path}`, { method, headers: { ...(authenticated ? { authorization: "Bearer valid" } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
beforeEach(() => { rpc.mockReset(); authorize.mockClear(); authorizeAdmin.mockClear(); });
it("rejects supplied invalid sessions on public reads rather than downgrading", async () => {
  const result = await run("schedules", new Request("https://byus.example/api/schedules?month=2026-09", { headers: { authorization: "Bearer invalid" } }));
  expect(result.status).toBe(401); expect(rpc).not.toHaveBeenCalled();
});
it("takes subscription owner only from auth and rejects extra input fields", async () => {
  expect((await run("subscription", request("/api", { subscribed: true, appUserId: id }, true, "PUT"), { id })).status).toBe(422);
  expect(rpc).not.toHaveBeenCalled(); rpc.mockResolvedValue({ scheduleId: id, subscribed: true });
  const result = await run("subscription", request("/api", { subscribed: true }, true, "PUT"), { id });
  expect(result.status).toBe(200); expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(rpc).toHaveBeenCalledWith("fan_web_set_schedule_subscription", { p_app_user_id: owner, p_schedule_id: id, p_subscribed: true });
});
it("encodes ordered pagination and preserves month/artist bounds", async () => {
  rpc.mockResolvedValue({ items: [], nextCursor: { at: "2026-09-01T00:00:00Z", id } });
  const result = await run("schedules", request("/api?month=2026-09&celebritySlug=artist-one"));
  expect(result.status).toBe(200); const data = await result.json(); expect(JSON.parse(Buffer.from(data.nextCursor, "base64url").toString())).toEqual({ at: "2026-09-01T00:00:00Z", id });
  expect(rpc).toHaveBeenLastCalledWith("fan_web_list_schedules", expect.objectContaining({ p_app_user_id: null, p_celebrity_slug: "artist-one", p_limit: 100, p_starts_at: "2026-08-31T15:00:00.000Z" }));
});
it("keeps viewer writes out of RPC and uses one correlated server actor for mutations", async () => {
  authorizeAdmin.mockResolvedValueOnce({ appUserId: owner, allowlistId: id, role: "viewer", email: "admin@example.test" });
  expect((await run("admin-live-settings", request("/api", {}, true, "PUT"), { id })).status).toBe(403); expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ accepting: false, closesAt: null, visibility: "public", revision: 1 });
  expect((await run("admin-live-settings", request("/api", { expectedRevision: 0, accepting: false, closesAt: null, visibility: "public" }, true, "PUT"), { id })).status).toBe(200);
  expect(rpc.mock.calls[0][1].p_correlation_id).toBe(authorizeAdmin.mock.calls[1]?.[1]);
});
it("returns stable deadline errors and hides RPC details", async () => {
  rpc.mockRejectedValueOnce(new Error("db: FAN_WEB_CLOSED secret"));
  const result = await run("live-submissions", request("/api", { kind: "question", body: "Hello", idempotencyKey: id }, true), { slug: "event" });
  expect(result.status).toBe(409); expect(await result.json()).toEqual({ error: { code: "FAN_WEB_CLOSED" } });
  rpc.mockRejectedValueOnce(new Error("database password"));
  const fail = await run("schedule", request("/api"), { id }); expect(fail.status).toBe(503); expect(await fail.text()).not.toContain("password");
});
it("rejects oversized JSON before writes and invalid opaque cursors", async () => {
  expect((await run("requests", request("/api", { note: "a".repeat(17000) }, true))).status).toBe(413);
  expect((await run("suggestions", request("/api?cursor=%%", undefined, true))).status).toBe(422); expect(rpc).not.toHaveBeenCalled();
});
it("treats malformed server projections as unavailable without leaking internal fields", async () => {
  rpc.mockResolvedValueOnce({ items: [], nextCursor: null, appUserId: owner });
  const result = await run("suggestions", request("/api", undefined, true));
  expect(result.status).toBe(503); expect(await result.text()).not.toContain(owner);
});
it("publishes canonical time-zone and reviewed-place capabilities while honestly disabling an absent import provider", async () => {
  const result = await run("suggestion-options", request("/api?locale=en"));
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual(expect.objectContaining({ defaultTimeZone: "UTC", timeZoneChangeRequiresConfirmation: true,
    officialImport: { available: false }, placeSearch: { available: true, provider: "byus_reviewed_schedules" }, timeZones: expect.arrayContaining(["UTC", "Asia/Seoul"]) }));
  expect(authorize).not.toHaveBeenCalled(); expect(rpc).not.toHaveBeenCalled();
});
it("keeps import authenticated and searches only the reviewed-place RPC", async () => {
  expect((await run("suggestion-import", request("/api", { sourceUrl: "https://example.test/event", locale: "ko" }))).status).toBe(401);
  const imported = await run("suggestion-import", request("/api", { sourceUrl: "https://example.test/event", locale: "ko" }, true));
  expect(imported.status).toBe(503); expect(await imported.json()).toEqual({ error: { code: "FAN_WEB_OFFICIAL_IMPORT_UNAVAILABLE" } });
  rpc.mockResolvedValueOnce({ places: [{ name: "KSPO Dome" }] });
  const place = await run("place-search", request("/api", { query: "KSPO Dome", locale: "en" }, true));
  expect(place.status).toBe(200); expect(await place.json()).toEqual({ places: [{ name: "KSPO Dome" }] });
  expect(rpc).toHaveBeenCalledWith("fan_web_search_schedule_places", { p_query: "KSPO Dome", p_locale: "en", p_limit: 20 });
});
it("returns only fields verified by the official metadata provider", async () => {
  const importOfficial = vi.fn(async () => ({ title: "NCHIVE fan signing", startsAt: "2026-10-24T05:00:00.000Z", location: "NCHIVE Hall", officialSourceUrl: "https://example.test/event" }));
  const withImport = createParticipationHandler({ rpc, authorize, authorizeAdmin, importOfficialSchedule: importOfficial });
  const result = await withImport("suggestion-import", request("/api", { sourceUrl: "https://example.test/event", locale: "ko" }, true));
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ title: "NCHIVE fan signing", startsAt: "2026-10-24T05:00:00.000Z", location: "NCHIVE Hall", officialSourceUrl: "https://example.test/event" });
  expect(importOfficial).toHaveBeenCalledWith("https://example.test/event");
});
it("converts native local schedule times, preserves online state, and rejects DST ambiguity", async () => {
  const item = { id, celebritySlug: "artist-one", title: "Stream", kind: "event", startsAt: "2026-09-30T16:00:00.000Z", endsAt: null,
    timeZone: "Asia/Seoul", isOnline: true, location: "", participationInstructions: "", description: "", sourceUrl: null, locale: "ko", status: "pending",
    revision: 1, reviewReason: null, reviewedAt: null, scheduleId: null, scheduleHref: null, createdAt: "2026-09-01T00:00:00Z" };
  rpc.mockResolvedValue({ item, replayed: false });
  const body = { celebritySlug: "artist-one", title: "Stream", kind: "event", startsAtLocal: "2026-10-01T01:00", endsAtLocal: null,
    timeZone: "ROK", isOnline: true, location: "", participationInstructions: "", description: "", sourceUrl: null, locale: "ko", idempotencyKey: id };
  expect((await run("suggestions", request("/api", body, true))).status).toBe(201);
  expect(rpc).toHaveBeenCalledWith("fan_web_submit_schedule_suggestion", { p_app_user_id: owner, p_payload: expect.objectContaining({ startsAt: "2026-09-30T16:00:00.000Z", endsAt: null, timeZone: "Asia/Seoul", isOnline: true }) });
  const invalid = await run("suggestions", request("/api", { ...body, startsAtLocal: "2026-11-01T01:30", timeZone: "America/New_York" }, true));
  expect(invalid.status).toBe(422); expect(await invalid.json()).toEqual({ error: { code: "FAN_WEB_LOCAL_TIME_INVALID" } });
});
it("keeps legacy artists while distinguishing a definite fanpage from possible matches", async () => {
  const existing = { slug: "artist-one", name: "Artist", imageUrl: "/artist.webp", href: "/artist-one" };
  rpc.mockResolvedValue({ existingFanpage: existing, possibleMatches: [], artists: [existing] });
  const result = await run("request-check", request("/api", { name: "Artist", officialSocialUrl: "https://instagram.com/artist", locale: "en" }));
  expect(result.status).toBe(200); expect(await result.json()).toEqual({ existingFanpage: existing, possibleMatches: [], artists: [existing] });
});

const submission = { id, kind: "question", body: "Question", status: "submitted", revision: 1, createdAt: "2026-10-01T00:00:00Z", selectedAt: null, deletedAt: null };
it("preserves exact legacy HTTP mutation shapes and opts songs in explicitly", async () => {
  rpc.mockResolvedValueOnce({ item: submission, replayed: false });
  const legacy = await run("live-submissions", request("/api", { kind: "question", body: "Question", idempotencyKey: id }, true), { slug: "event" });
  expect(await legacy.json()).toEqual({ item: submission, replayed: false });
  expect(rpc.mock.calls[0][1]).not.toHaveProperty("p_extended");
  const song = { provider: "manual", trackId: null, title: "Title", artist: "Artist", album: null, artworkUrl: null, sourceUrl: null };
  expect((await run("live-submissions", request("/api", { kind: "song", body: "Title", song, publicVisible: true, idempotencyKey: id }, true), { slug: "event" })).status).toBe(422);
  rpc.mockResolvedValueOnce({ item: { ...submission, kind: "song", body: "Title", song, publicVisible: true }, replayed: false });
  const extended = await run("live-submissions", request("/api?contract=songs-v1", { kind: "song", body: "Title", song, publicVisible: true, idempotencyKey: id }, true), { slug: "event" });
  expect(extended.status).toBe(201);
  expect(rpc).toHaveBeenLastCalledWith("fan_web_submit_live_submission", expect.objectContaining({ p_song: song, p_body: "Title", p_public_visible: true, p_extended: true }));
});
it("uses legacy parsers for old fan/admin reads and admin PATCH responses", async () => {
  const settings = { accepting: true, closesAt: null, visibility: "public", revision: 1 };
  rpc.mockResolvedValueOnce({ settings, access: "public", mine: [submission], items: [], nextCursor: null });
  const fan = await run("live-submissions", request("/api"), { slug: "event" });
  expect((await fan.json()).mine).toEqual([submission]);
  const adminItem = { ...submission, nickname: "Fan", avatarUrl: "/avatar.webp" };
  rpc.mockResolvedValueOnce({ settings, items: [adminItem], nextCursor: null });
  expect((await (await run("admin-live-submissions", request("/api", undefined, true), { id })).json()).items).toEqual([adminItem]);
  rpc.mockResolvedValueOnce(adminItem);
  expect(await (await run("admin-live-submission", request("/api", { action: "select", expectedRevision: 1, reason: null }, true, "PATCH"), { id })).json()).toEqual(adminItem);
});

describe("fan page request approval: official or fan-made page", () => {
  const celebrity = "30000000-0000-4000-8000-000000000003";
  const approved = (pageVerification: "verified" | "unverified") => ({ item: { id, name: "Fan page", subjectType: "artist", officialSocialUrl: "https://x.com/fanpage", note: "", locale: "ko",
    status: "approved", revision: 2, reviewReason: null, reviewedAt: "2026-11-26T09:00:00Z", artist: null, createdAt: "2026-11-25T09:00:00Z", pageVerification }, replayed: false });

  it("opens the linked page as fan-made (unverified) unless the admin asks otherwise", async () => {
    rpc.mockResolvedValueOnce(approved("unverified"));
    const result = await run("admin-request", request("/api", { expectedRevision: 1, decision: "approve", reason: null, celebrityId: celebrity, locale: "ko" }, true, "PATCH"), { id });
    expect(result.status).toBe(200);
    expect((await result.json()).item.pageVerification).toBe("unverified");
    expect(rpc).toHaveBeenCalledWith("fan_web_admin_review_fanpage_request", expect.objectContaining({ p_celebrity_id: celebrity, p_verification: "unverified", p_verification_reason: null }));
  });

  it("needs a reason to open the page as kyaa official", async () => {
    const asked = { expectedRevision: 1, decision: "approve", reason: null, celebrityId: celebrity, locale: "ko", verification: "verified" };
    expect((await run("admin-request", request("/api", asked, true, "PATCH"), { id })).status).toBe(422);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce(approved("verified"));
    expect((await run("admin-request", request("/api", { ...asked, verificationReason: "소속사 공식 계정 확인" }, true, "PATCH"), { id })).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("fan_web_admin_review_fanpage_request", expect.objectContaining({ p_verification: "verified", p_verification_reason: "소속사 공식 계정 확인" }));
  });

  it("switches an approved request's page later, keeps viewers out and answers a missing reason as a bad request", async () => {
    rpc.mockResolvedValueOnce(approved("verified"));
    const switched = await run("admin-page-verification", request("/api", { verification: "verified", reason: "팀 동의 받음", locale: "ko" }, true, "PATCH"), { id });
    expect(switched.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("fan_web_admin_set_page_verification", expect.objectContaining({ p_request_id: id, p_verification: "verified", p_reason: "팀 동의 받음", p_locale: "ko" }));
    rpc.mockRejectedValueOnce(new Error("FAN_WEB_INVALID_VERIFICATION_REASON"));
    const missing = await run("admin-page-verification", request("/api", { verification: "unverified", reason: null, locale: "ko" }, true, "PATCH"), { id });
    expect(missing.status).toBe(422);
    expect(await missing.json()).toEqual({ error: { code: "FAN_WEB_INVALID_VERIFICATION_REASON" } });
    rpc.mockClear();
    authorizeAdmin.mockResolvedValueOnce({ appUserId: owner, allowlistId: id, role: "viewer", email: "admin@example.test" });
    expect((await run("admin-page-verification", request("/api", { verification: "verified", reason: "x", locale: "ko" }, true, "PATCH"), { id })).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
});

it("passes the database's own approval answer (local DB, 20270116070200) through the route schema", async () => {
  const answer = (await import("./fixtures/fan_web_admin_review_fanpage_request.json")).default;
  rpc.mockResolvedValueOnce(answer);
  const result = await run("admin-request", request("/api", { expectedRevision: 1, decision: "approve", reason: null, celebrityId: "7e570000-0000-4000-8000-000000001126", locale: "ko" }, true, "PATCH"), { id: answer.item.id });
  expect(result.status).toBe(200);
  expect((await result.json()).item).toMatchObject({ status: "approved", pageVerification: "unverified" });
});
describe("schedule detail", () => {
  const schedule = { kind: "broadcast", startsAt: "2026-12-06T11:30:00Z", endsAt: "2026-12-06T12:30:00Z", timeZone: "Asia/Seoul", location: "카카오 쇼핑라이브", participationInstructions: "",
    id, celebrityId: owner, celebritySlug: "leeyoonmi", celebrityName: "이윤미", title: "이윤미PICK 바르도 특가", description: "", officialSourceUrl: "https://shoppinglive.kakao.com/live/62577",
    status: "published", revision: 1, subscribed: null, detailHref: `/live/calendar/schedules/${id}` };
  const broadcast = (scheduleId: string, startsAt: string) => ({ id: scheduleId, platform: "kakao", title: "바르도 라이브", startsAt, endsAt: startsAt.replace("T11", "T12"), url: "https://shoppinglive.kakao.com/live/62577",
    thumbnailUrl: "https://example.test/thumb.jpg", brandSlug: "bardot", brandName: "바르도", brandLogoUrl: "/images/brands/bardot.png" });
  const others = ["30000000-0000-4000-8000-000000000003", "30000000-0000-4000-8000-000000000004", "30000000-0000-4000-8000-000000000005", "30000000-0000-4000-8000-000000000006", "30000000-0000-4000-8000-000000000007"];
  const commerce = { youtubeLive: false, reward: { points: 5, dailyLimit: 5, remaining: null }, brands: [],
    upcoming: [broadcast(others[0]!, "2026-12-05T11:00:00Z"), broadcast(id, "2026-12-06T11:30:00Z"), broadcast(others[1]!, "2026-12-08T11:00:00Z")],
    past: others.slice(2).map((other, index) => broadcast(other, `2026-11-2${index}T11:00:00Z`)) };
  it("adds the imported broadcast behind the schedule and four other broadcasts of the creator", async () => {
    rpc.mockImplementation(async (name: string) => name === "fan_web_get_schedule" ? schedule : commerce);
    const creatorImage = vi.fn(async () => "/images/celebrities/leeyoonmi/profile.webp");
    const result = await createParticipationHandler({ rpc, authorize, authorizeAdmin, creatorImage })("schedule", request("/api?locale=ko"), { id });
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body.broadcast).toEqual(expect.objectContaining({ id, platform: "kakao", thumbnailUrl: "https://example.test/thumb.jpg", brandName: "바르도", brandLogoUrl: "/images/brands/bardot.png" }));
    expect(body.otherBroadcasts.map((item: { id: string }) => item.id)).toEqual(others.slice(0, 4));
    expect(body.creatorImageUrl).toBe("/images/celebrities/leeyoonmi/profile.webp");
    expect(rpc).toHaveBeenCalledWith("read_creator_commerce", { p_slug: "leeyoonmi", p_locale: "ko", p_actor: null });
    expect(creatorImage).toHaveBeenCalledWith("leeyoonmi", "ko");
  });
  it("still opens the schedule when the broadcast read fails or the schedule was not imported", async () => {
    rpc.mockImplementation(async (name: string) => { if (name === "fan_web_get_schedule") return schedule; throw new Error("down"); });
    const failed = await run("schedule", request("/api"), { id });
    expect(failed.status).toBe(200); expect(await failed.json()).toEqual(expect.objectContaining({ id, broadcast: null, otherBroadcasts: [], creatorImageUrl: null }));
    rpc.mockImplementation(async (name: string) => name === "fan_web_get_schedule" ? schedule : { ...commerce, upcoming: [], past: [] });
    expect(await (await run("schedule", request("/api"), { id })).json()).toEqual(expect.objectContaining({ broadcast: null, otherBroadcasts: [] }));
  });
  it("answers 404 for a missing schedule without reading broadcasts", async () => {
    rpc.mockResolvedValueOnce(null);
    expect((await run("schedule", request("/api"), { id })).status).toBe(404);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
