import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createFeedHandler, type FeedDependencies } from "./feed";

const noticeId = "00000000-0000-4000-8000-000000000001";
const postId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const checkpoint = { offset: 1, anchor: "a".repeat(64), fingerprint: "b".repeat(64), count: 1 };
const completeWindow = { frontier: null, truncated: false } as const;
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Official" }] }] };
const notice = {
  kind: "notice" as const, id: noticeId, slug: "welcome", title: "Welcome", body,
  pinned: true, noticeKind: "welcome" as const, postType: "notice" as const, visibility: "public" as const,
  revision: 1, publishedAt: "2026-09-01T00:00:00Z", commentCount: 2,
};
const post = {
  kind: "fan_post" as const, id: postId, celebritySlug: "artist", body: "Fan post", visibility: "public" as const,
  revision: 1, author: { nickname: "Fan", avatarUrl: "/images/avatars/star-pink.webp" }, assets: [],
  createdAt: "2026-09-20T00:00:00Z", updatedAt: "2026-09-20T00:00:00Z", isOwner: false,
  likeCount: 0, liked: false, commentCount: 0,
};
const chzzk = { id: "99", text: "Official channel", date: "2026-10-01", images: [] };

function dependencies(): FeedDependencies {
  return {
    rpc: vi.fn(), authorize: vi.fn().mockResolvedValue({ appUserId: userId }), authorizeAdmin: vi.fn(),
    chzzkChannel: vi.fn().mockResolvedValue("a".repeat(32)), readChzzk: vi.fn(),
  };
}
const request = (query = "", authorization?: string) => new Request(`https://byus.test/api/celebrities/artist/feed${query}`, {
  headers: authorization ? { authorization } : undefined,
});

describe("unified creator feed", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens a numbered page from the row before it and reports the total", async () => {
    const deps = dependencies();
    const before = { rank: 0, at: "2026-09-21T00:00:00+09:00", kind: "fan_post", id: "00000000-0000-4000-8000-000000000009" };
    vi.mocked(deps.rpc).mockImplementation(async name => name === "read_creator_feed_position" ? { total: 23, before }
      : name === "read_unified_creator_feed" ? { entries: [{ pinRank: 0, item: post }], hasMore: false } : []);
    const handler = createFeedHandler(deps);
    const page = await (await handler(request("?source=fans&limit=10&offset=10", "Bearer test"), "artist")).json();
    expect(page.total).toBe(23);
    expect(deps.rpc).toHaveBeenCalledWith("read_creator_feed_position", { p_app_user_id: userId, p_slug: "artist", p_source: "fans", p_news: null, p_search: "", p_offset: 10, p_locale: "ko" });
    expect(deps.rpc).toHaveBeenCalledWith("read_unified_creator_feed", expect.objectContaining({ p_before_rank: 0, p_before_at: before.at, p_before_kind: "fan_post", p_before_id: before.id }));
    // 예전 화면은 offset 을 보내지 않고, 응답에도 total 이 없다.
    expect(await (await handler(request("?source=fans&limit=10"), "artist")).json()).not.toHaveProperty("total");
  });

  it("lists nothing past the last page, and keeps the first page open when the count cannot be read", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockImplementation(async name => name === "read_creator_feed_position" ? { total: 3, before: null }
      : name === "read_unified_creator_feed" ? { entries: [{ pinRank: 0, item: post }], hasMore: false } : []);
    const past = await (await createFeedHandler(deps)(request("?source=fans&offset=30"), "artist")).json();
    expect(past).toMatchObject({ items: [], nextCursor: null, total: 3 });
    expect(deps.rpc).not.toHaveBeenCalledWith("read_unified_creator_feed", expect.anything());
    vi.mocked(deps.rpc).mockImplementation(async name => {
      if (name === "read_creator_feed_position") throw new Error("FAN_WEB_UNAVAILABLE");
      return name === "read_unified_creator_feed" ? { entries: [{ pinRank: 0, item: post }], hasMore: false } : [];
    });
    const first = await createFeedHandler(deps)(request("?source=fans&offset=0"), "artist");
    expect(first.status).toBe(200);
    const body = await first.json();
    expect(body.items).toHaveLength(1);
    expect(body).not.toHaveProperty("total");
    expect((await createFeedHandler(deps)(request("?source=fans&offset=10"), "artist")).status).toBe(503);
  });

  it("rejects an offset with a cursor, a bad offset, or a list that mixes in CHZZK posts", async () => {
    const deps = dependencies();
    for (const query of ["?source=fans&offset=-1", "?source=fans&offset=a", "?source=fans&offset=0&cursor=e30", "?source=all&offset=0", "?media=1&offset=0"]) {
      expect((await createFeedHandler(deps)(request(query), "artist")).status).toBe(400);
    }
    expect(deps.rpc).not.toHaveBeenCalled();
  });

  it("normalizes and binds search to authorized source and pagination", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({entries: [{pinRank: 0, item: post}], hasMore: true});
    const handler = createFeedHandler(deps);
    const first = await handler(request("?source=fans&locale=en&q=%20Fan%20&limit=1", "Bearer test"), "artist");
    expect(first.status).toBe(200);
    const page = await first.json();
    expect(deps.rpc).toHaveBeenCalledWith("read_unified_creator_feed", expect.objectContaining({p_search:"Fan", p_source:"fans", p_locale:"en", p_app_user_id:userId}));
    expect((await handler(request(`?source=fans&locale=en&q=other&cursor=${page.nextCursor}`, "Bearer test"), "artist")).status).toBe(400);
    expect((await handler(request(`?source=fans&locale=en&q=Fan&cursor=${page.nextCursor}`, "Bearer test"), "artist")).status).toBe(200);
    expect((await handler(request(`?q=${"x".repeat(101)}`), "artist")).status).toBe(400);
    expect((await handler(request("?q=a&q=b"), "artist")).status).toBe(400);
    expect((await handler(request("?media=1&q=a"), "artist")).status).toBe(400);
  });

  it("marks board items the page artist wrote, and still loads when the mark cannot be read", async () => {
    const deps = dependencies();
    const other = { ...post, id: "00000000-0000-4000-8000-000000000004", createdAt: "2026-09-19T00:00:00Z" };
    vi.mocked(deps.rpc).mockImplementation(async name => name === "fan_feed_artist_authors" ? [postId] : name === "fan_post_artist_reactions" ? [] : { entries: [{ pinRank: 0, item: post }, { pinRank: 0, item: other }, { pinRank: 1, item: notice }], hasMore: false });
    const page = await (await createFeedHandler(deps)(request("?source=all"), "artist")).json();
    expect(deps.rpc).toHaveBeenCalledWith("fan_feed_artist_authors", { p_ids: [postId, other.id] });
    expect(page.items.find((item: { id: string }) => item.id === postId).artist).toBe(true);
    expect(page.items.find((item: { id: string }) => item.id === other.id).artist).toBeUndefined();

    vi.mocked(deps.rpc).mockImplementation(async name => { if (name === "fan_feed_artist_authors") throw new Error("missing"); return name === "fan_post_artist_reactions" ? [] : { entries: [{ pinRank: 0, item: post }], hasMore: false }; });
    const fallback = await createFeedHandler(deps)(request("?source=fans"), "artist");
    expect(fallback.status).toBe(200);
    expect((await fallback.json()).items[0].artist).toBeUndefined();
  });

  it("marks fan posts the page artist reacted to, and still loads when the mark cannot be read", async () => {
    const deps = dependencies();
    const other = { ...post, id: "00000000-0000-4000-8000-000000000004", createdAt: "2026-09-19T00:00:00Z" };
    vi.mocked(deps.rpc).mockImplementation(async name => name === "fan_post_artist_reactions" ? [postId] : { entries: [{ pinRank: 0, item: post }, { pinRank: 0, item: other }, { pinRank: 1, item: notice }], hasMore: false });
    const page = await (await createFeedHandler(deps)(request("?source=all"), "artist")).json();
    expect(deps.rpc).toHaveBeenCalledWith("fan_post_artist_reactions", { p_post_ids: [postId, other.id] });
    expect(page.items.find((item: { id: string }) => item.id === postId).artistReacted).toBe(true);
    expect(page.items.find((item: { id: string }) => item.id === other.id).artistReacted).toBeUndefined();

    vi.mocked(deps.rpc).mockImplementation(async name => { if (name === "fan_post_artist_reactions") throw new Error("missing"); return { entries: [{ pinRank: 0, item: post }], hasMore: false }; });
    const fallback = await createFeedHandler(deps)(request("?source=fans"), "artist");
    expect(fallback.status).toBe(200);
    expect((await fallback.json()).items[0].artistReacted).toBeUndefined();
  });

  it("normalizes decomposed input before binding the cursor", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({entries:[{pinRank:0,item:post}],hasMore:true});
    const handler = createFeedHandler(deps);
    const first = await handler(request("?source=fans&q=e%CC%81&limit=1"), "artist");
    const page = await first.json();
    expect(deps.rpc).toHaveBeenCalledWith("read_unified_creator_feed", expect.objectContaining({p_search:"é"}));
    expect((await handler(request(`?source=fans&q=%C3%A9&cursor=${page.nextCursor}`), "artist")).status).toBe(200);
  });

  it("passes search to CHZZK and retains continuation when all sources are selected", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({entries:[],hasMore:false});
    vi.mocked(deps.readChzzk).mockResolvedValue({items:[],start:checkpoint,hasMore:true,frontier:"2026-10-01T00:00:00Z",truncated:true});
    const response = await createFeedHandler(deps)(request("?q=channel"), "artist");
    expect(response.status).toBe(200);
    expect(deps.readChzzk).toHaveBeenCalledWith("a".repeat(32), null, 21, "channel");
    expect((await response.json()).nextCursor).toEqual(expect.any(String));
  });

  it.each(["?media=0", "?media=true", "?media=", "?media=1&media=1"])("rejects invalid media mode %s before querying", async query => {
    const deps = dependencies();
    expect((await createFeedHandler(deps)(request(query), "artist")).status).toBe(400);
    expect(deps.rpc).not.toHaveBeenCalled();
  });

  it("binds media pagination to its filter and skips external text streams", async () => {
    const deps = dependencies();
    const imagePost = { ...post, assets: [{ id: userId, width: 100, height: 100 }] };
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [{ pinRank: 0, item: imagePost }], hasMore: true });
    const handler = createFeedHandler(deps);
    const first = await handler(request("?media=1&limit=1"), "artist");
    expect(first.status).toBe(200);
    const page = await first.json();
    expect(page.items).toEqual([imagePost]);
    expect(JSON.parse(Buffer.from(page.nextCursor, "base64url").toString())).toHaveProperty("mediaOnly", true);
    expect(deps.rpc).toHaveBeenCalledWith("read_unified_creator_feed", expect.objectContaining({ p_media_only: true }));
    expect(deps.chzzkChannel).not.toHaveBeenCalled();
    expect(deps.readChzzk).not.toHaveBeenCalled();
    expect((await handler(request(`?limit=1&cursor=${page.nextCursor}`), "artist")).status).toBe(400);
    expect((await handler(request(`?media=1&limit=1&cursor=${page.nextCursor}`), "artist")).status).toBe(200);
    expect(deps.rpc).toHaveBeenCalledWith("read_unified_creator_feed", expect.objectContaining({ p_before_id: postId, p_media_only: true }));
  });

  it("keeps old ordinary-feed cursors compatible and rejects them for media pages", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [], hasMore: false });
    const oldCursor = Buffer.from(JSON.stringify({ v: 1, slug: "artist", source: "fans", news: null, locale: "ko",
      db: null, dbDone: false, chzzk: null, chzzkDone: true })).toString("base64url");
    const handler = createFeedHandler(deps);
    expect((await handler(request(`?source=fans&cursor=${oldCursor}`), "artist")).status).toBe(200);
    expect(vi.mocked(deps.rpc).mock.calls[0][1]).not.toHaveProperty("p_media_only");
    expect((await handler(request(`?source=fans&media=1&cursor=${oldCursor}`), "artist")).status).toBe(400);
  });

  it("classifies malformed database output as unavailable rather than invalid user input", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [{ pinRank: 0, item: {
      kind: "cheer", id: postId, body: "Cheer", nickname: "Fan", avatarUrl: "/images/avatars/star-pink.webp",
      createdAt: "2026-09-20T00:00:00Z", isOwner: false,
    } }], hasMore: false });
    const result = await createFeedHandler(deps)(request("?source=fans"), "artist");
    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({ error: { code: "FAN_WEB_UNAVAILABLE" } });
  });

  it("returns mixed fan posts and cheers with their reaction and reply counts", async () => {
    const deps = dependencies();
    const cheer = { kind: "cheer", id: userId, body: "Cheer", nickname: "Fan", avatarUrl: "/images/avatars/star-pink.webp",
      createdAt: "2026-09-19T00:00:00Z", isOwner: false, replyCount: 1, clapCount: 2, viewerClapped: true };
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [{ pinRank: 0, item: post }, { pinRank: 0, item: cheer }], hasMore: false });
    const result = await createFeedHandler(deps)(request("?source=fans"), "artist");
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ items: [post, cheer], nextCursor: null, unavailableSources: [] });
  });

  it("merges pinned official, CHZZK, and fan rows without dropping an unread database row", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc)
      .mockResolvedValueOnce({ entries: [{ pinRank: 1, item: notice }, { pinRank: 0, item: post }], hasMore: false })
      .mockResolvedValueOnce({ entries: [{ pinRank: 0, item: post }], hasMore: false });
    vi.mocked(deps.readChzzk).mockResolvedValue({
      items: [{ item: chzzk, after: checkpoint, hasMore: false }], start: { ...checkpoint, offset: 0 }, hasMore: true, ...completeWindow,
    });
    const handler = createFeedHandler(deps);
    const first = await handler(request("?limit=2"), "artist");
    const firstBody = await first.json();
    // The page still holds the pinned notice (database paging), but it reads in time order.
    expect(firstBody.items.map((item: { kind: string }) => item.kind)).toEqual(["chzzk", "notice"]);
    expect(firstBody.items[1].body).toEqual(body);
    expect(firstBody.nextCursor).toEqual(expect.any(String));
    expect(JSON.parse(Buffer.from(firstBody.nextCursor, "base64url").toString())).not.toHaveProperty("mediaOnly");
    expect(first.headers.get("cache-control")).toBe("private, no-store");
    expect(first.headers.get("vary")).toBe("Authorization");
    expect((await handler(request(`?limit=2&cursor=${firstBody.nextCursor}`), "other-artist")).status).toBe(400);

    const second = await handler(request(`?limit=2&cursor=${firstBody.nextCursor}`), "artist");
    expect((await second.json()).items).toEqual([post]);
    expect(deps.rpc).toHaveBeenCalledWith("read_unified_creator_feed", expect.objectContaining({
      p_before_kind: "notice", p_before_id: noticeId,
    }));
    expect(deps.readChzzk).toHaveBeenCalledTimes(1);
  });

  it("lists a pinned notice by its date instead of holding it at the top", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [{ pinRank: 2, item: notice }, { pinRank: 0, item: post }], hasMore: false });
    const response = await createFeedHandler(deps)(request("?source=fans"), "artist");
    const page = await response.json();
    expect(page.items.map((item: { kind: string }) => item.kind)).toEqual(["fan_post", "notice"]);
    expect(page.nextCursor).toBeNull();
  });

  it("returns database content and marks CHZZK unavailable without exposing provider errors", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [{ pinRank: 0, item: post }], hasMore: false });
    vi.mocked(deps.readChzzk).mockRejectedValue(new Error("provider secret"));
    const result = await createFeedHandler(deps)(request(), "artist");
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ items: [post], nextCursor: null, unavailableSources: ["chzzk"] });
  });

  it("requires a page-one refresh when the external unread boundary changes", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [], hasMore: false });
    vi.mocked(deps.readChzzk)
      .mockResolvedValueOnce({ items: [{ item: chzzk, after: checkpoint, hasMore: true }], start: checkpoint, hasMore: true, ...completeWindow })
      .mockRejectedValueOnce(new Error("FEED_CURSOR_EXPIRED"));
    const handler = createFeedHandler(deps);
    const first = await handler(request("?source=official&news=chzzk&limit=1"), "artist");
    const cursor = (await first.json()).nextCursor;
    const expired = await handler(request(`?source=official&news=chzzk&limit=1&cursor=${cursor}`), "artist");
    expect(expired.status).toBe(409);
    expect(await expired.json()).toEqual({ error: { code: "FEED_CURSOR_EXPIRED" } });
  });

  it("preserves provider order for date-only CHZZK rows across pages", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [], hasMore: false });
    const firstAfter = { ...checkpoint, offset: 1 };
    const secondAfter = { ...checkpoint, offset: 2 };
    vi.mocked(deps.readChzzk)
      .mockResolvedValueOnce({ items: [
        { item: { ...chzzk, id: "10" }, after: firstAfter, hasMore: true },
        { item: { ...chzzk, id: "9" }, after: secondAfter, hasMore: false },
      ], start: { ...checkpoint, offset: 0 }, hasMore: true, ...completeWindow })
      .mockResolvedValueOnce({ items: [
        { item: { ...chzzk, id: "9" }, after: secondAfter, hasMore: false },
      ], start: firstAfter, hasMore: true, ...completeWindow });
    const handler = createFeedHandler(deps);
    const first = await handler(request("?source=official&news=chzzk&limit=1"), "artist");
    const firstBody = await first.json();
    expect(firstBody.items[0].id).toBe("10");
    const second = await handler(request(`?source=official&news=chzzk&limit=1&cursor=${firstBody.nextCursor}`), "artist");
    expect((await second.json()).items[0].id).toBe("9");
  });

  it("holds unpinned database rows while a filtered external scan has no known item frontier", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [{ pinRank: 0, item: post }], hasMore: false });
    vi.mocked(deps.readChzzk).mockResolvedValue({
      items: [], start: { ...checkpoint, offset: 60 }, hasMore: true,
      frontier: "2026-09-25T00:00:00.000Z", truncated: true,
    });
    const result = await createFeedHandler(deps)(request("?limit=20"), "artist");
    const data = await result.json();
    expect(data.items).toEqual([]);
    expect(data.nextCursor).toEqual(expect.any(String));
  });

  it("returns a short page and holds database rows behind a partial external scan frontier", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [{ pinRank: 0, item: { ...post, createdAt: "2026-09-01T00:00:00Z" } }], hasMore: false });
    vi.mocked(deps.readChzzk).mockResolvedValue({
      items: [{ item: chzzk, after: checkpoint, hasMore: true }], start: { ...checkpoint, offset: 0 }, hasMore: true,
      frontier: "2026-09-15T00:00:00.000Z", truncated: true,
    });
    const result = await createFeedHandler(deps)(request("?limit=20"), "artist");
    const data = await result.json();
    expect(data.items).toEqual([{ ...chzzk, kind: "chzzk" }]);
    expect(data.nextCursor).toEqual(expect.any(String));
  });

  it("validates cursor query binding and optional authentication", async () => {
    const deps = dependencies();
    vi.mocked(deps.rpc).mockResolvedValue({ entries: [], hasMore: false });
    vi.mocked(deps.chzzkChannel).mockResolvedValue(null);
    const handler = createFeedHandler(deps);
    expect((await handler(request("?source=fans"), "artist")).status).toBe(200);
    expect(deps.authorize).not.toHaveBeenCalled();
    const first = await handler(request("?source=fans&limit=1", "Bearer token"), "artist");
    expect(deps.authorize).toHaveBeenCalledWith("Bearer token");
    const cursor = (await first.json()).nextCursor;
    expect(cursor).toBeNull();
    expect((await handler(request("?source=unknown"), "artist")).status).toBe(400);
  });
});

describe("creator feed per-account concurrency cap", () => {
  it("answers 429 with Retry-After to a signed-in account's 5th to 20th running read, without calling the database", async () => {
    const deps = dependencies();
    const releases: (() => void)[] = [];
    vi.mocked(deps.rpc).mockImplementation(name => name === "read_unified_creator_feed"
      ? new Promise(resolve => { releases.push(() => resolve({ entries: [{ pinRank: 0, item: post }], hasMore: false })); }) : Promise.resolve([]));
    const handler = createFeedHandler(deps);
    const pending = Array.from({ length: 20 }, () => handler(request("?source=fans&limit=7", "Bearer test"), "artist"));
    await vi.waitFor(() => expect(releases).toHaveLength(4));
    const feedCalls = () => vi.mocked(deps.rpc).mock.calls.filter(([name]) => name === "read_unified_creator_feed").length;
    expect(feedCalls()).toBe(4);
    releases.forEach(release => release());
    const responses = await Promise.all(pending);
    expect(responses.filter(response => response.status === 200)).toHaveLength(4);
    const limited = responses.filter(response => response.status === 429);
    expect(limited).toHaveLength(16);
    expect(limited[0]!.headers.get("retry-after")).toBe("3");
    expect(await limited[0]!.json()).toEqual({ error: { code: "HEAVY_READ_BUSY" } });
    expect(feedCalls()).toBe(4);
    // Slots are free again once the answers are built.
    vi.mocked(deps.rpc).mockImplementation(async name => name === "read_unified_creator_feed" ? { entries: [], hasMore: false } : []);
    expect((await handler(request("?source=fans&limit=7", "Bearer test"), "artist")).status).toBe(200);
  });

  it("does not cap reads without a signed-in account", async () => {
    const deps = dependencies();
    const releases: (() => void)[] = [];
    vi.mocked(deps.rpc).mockImplementation(name => name === "read_unified_creator_feed"
      ? new Promise(resolve => { releases.push(() => resolve({ entries: [], hasMore: false })); }) : Promise.resolve([]));
    const handler = createFeedHandler(deps);
    const pending = Array.from({ length: 6 }, () => handler(request("?source=fans"), "artist"));
    await vi.waitFor(() => expect(releases).toHaveLength(6));
    releases.forEach(release => release());
    expect((await Promise.all(pending)).map(response => response.status)).toEqual([200, 200, 200, 200, 200, 200]);
  });
});
