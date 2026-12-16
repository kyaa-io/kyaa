import { describe, expect, it, vi } from "vitest";
import { createGetPublicPopularPosts } from "./popular-posts";

vi.mock("server-only", () => ({}));

const empty = { items: [], hasMore: false };
const make = (groupsEnabled: boolean) => {
  const rpc = vi.fn(async () => empty);
  const authorize = vi.fn(async () => ({ appUserId: "11111111-1111-4111-8111-111111111111" }));
  const handler = createGetPublicPopularPosts({ rpc, authorize } as never, { groupsEnabled });
  return { rpc, authorize, handler };
};

describe("popular posts route", () => {
  it("asks for group posts when the groups feature is on", async () => {
    const { rpc, handler } = make(true);
    expect((await handler(new Request("http://x/api/public/popular-posts?locale=ko&page=2"))).status).toBe(200);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("read_public_popular_posts_period", { p_app_user_id: null, p_locale: "ko", p_page: 2, p_include_groups: true, p_sort: "likes", p_period: "week" });
  });

  it("excludes group posts in the query itself when the groups feature is off", async () => {
    const { rpc, handler } = make(false);
    expect((await handler(new Request("http://x/api/public/popular-posts?period=month"))).status).toBe(200);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("read_public_popular_posts_period", { p_app_user_id: null, p_locale: "ko", p_page: 1, p_include_groups: false, p_sort: "likes", p_period: "month" });
  });

  it("passes the selected sort to the database and rejects invalid sorts", async () => {
    const { rpc, handler } = make(true);
    expect((await handler(new Request("http://x/api/public/popular-posts?sort=views"))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("read_public_popular_posts_period", expect.objectContaining({ p_sort: "views" }));
    expect((await handler(new Request("http://x/api/public/popular-posts?sort=latest"))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("read_public_popular_posts_period", expect.objectContaining({ p_sort: "latest" }));
    expect((await handler(new Request("http://x/api/public/popular-posts?sort=unknown"))).status).toBe(400);
    expect((await handler(new Request("http://x/api/public/popular-posts?sort=views&sort=likes"))).status).toBe(400);
  });

  it("passes and validates the selected time window", async () => {
    const { rpc, handler } = make(true);
    expect((await handler(new Request("http://x/api/public/popular-posts?period=today&page=2"))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("read_public_popular_posts_period", expect.objectContaining({ p_period: "today" }));
    expect((await handler(new Request("http://x/api/public/popular-posts?period=month"))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("read_public_popular_posts_period", expect.objectContaining({ p_period: "month" }));
    expect((await handler(new Request("http://x/api/public/popular-posts?period=bad"))).status).toBe(400);
    expect((await handler(new Request("http://x/api/public/popular-posts?period=today&period=week"))).status).toBe(400);
  });

  it("reads the shared list with the flag for signed-in readers and checks the login", async () => {
    const { rpc, authorize, handler } = make(false);
    await handler(new Request("http://x/api/public/popular-posts?locale=en", { headers: { authorization: "Bearer t" } }));
    expect(authorize).toHaveBeenCalledWith("Bearer t");
    expect(rpc).toHaveBeenCalledWith("read_public_popular_posts_period", { p_app_user_id: null, p_locale: "en", p_page: 1, p_include_groups: false, p_sort: "likes", p_period: "week" });
  });
});

describe("popular posts writer pictures", () => {
  const fanId = "a9600000-0000-4000-8000-000000000001", groupId = "a9600000-0000-4000-8000-000000000002";
  const row = (source: "fan" | "group", id: string) => ({ source, id, pageRef: "p", pageName: "p", title: "글", nickname: "팬", createdAt: "2026-11-09T00:00:00Z", likeCount: 1, commentCount: 0, viewCount: null, asset: null });
  const list = { hasMore: false, items: [row("fan", fanId), row("group", groupId)] };
  it("adds each writer's picture to its row from one read, and leaves a row without an answer as it is", async () => {
    const rpc = vi.fn(async (name: string) => name === "public_post_author_avatars" ? { [`fan:${fanId}`]: "/images/avatars/heart-pink.webp" } : list);
    const body = await (await createGetPublicPopularPosts({ rpc, authorize: vi.fn() } as never, { groupsEnabled: true })(new Request("http://x/api/public/popular-posts"))).json();
    expect(rpc).toHaveBeenCalledWith("public_post_author_avatars", { p_fan_post_ids: [fanId], p_group_post_ids: [groupId] });
    expect(body.items.map((item: { avatarUrl?: string }) => item.avatarUrl)).toEqual(["/images/avatars/heart-pink.webp", undefined]);
  });
  it("still answers, without pictures, when they cannot be read or are not public avatar addresses", async () => {
    for (const answer of [() => { throw new Error("missing"); }, () => ({ [`fan:${fanId}`]: "https://elsewhere/x.png" })]) {
      const rpc = vi.fn(async (name: string) => name === "public_post_author_avatars" ? answer() : list);
      const response = await createGetPublicPopularPosts({ rpc, authorize: vi.fn() } as never, { groupsEnabled: true })(new Request("http://x/api/public/popular-posts"));
      expect(response.status).toBe(200);
      expect((await response.json()).items.every((item: { avatarUrl?: string }) => item.avatarUrl === undefined)).toBe(true);
    }
  });
});

describe("popular posts page pictures", () => {
  const row = (source: "fan" | "group", pageRef: string) => ({ source, id: "a9600000-0000-4000-8000-000000000001", pageRef, pageName: pageRef, title: "글", nickname: "팬", createdAt: "2026-11-09T00:00:00Z", likeCount: 1, commentCount: 0, viewCount: null, asset: null });
  it("adds each page's picture to its rows, once per page, and leaves rows of pages without one as they are", async () => {
    const rpc = vi.fn(async () => ({ hasMore: false, items: [row("fan", "elina"), row("fan", "elina"), row("group", "g1")] }));
    const pageImage = vi.fn(async (_source: string, ref: string) => ref === "elina" ? "https://x/elina.webp" : null);
    const handler = createGetPublicPopularPosts({ rpc, authorize: vi.fn() } as never, { groupsEnabled: true, pageImage });
    const body = await (await handler(new Request("http://x/api/public/popular-posts?period=month"))).json();
    expect(pageImage).toHaveBeenCalledTimes(2);
    expect(body.items.map((item: { pageImageUrl?: string }) => item.pageImageUrl)).toEqual(["https://x/elina.webp", undefined]);
  });
  it("still answers when a page's picture cannot be read", async () => {
    const rpc = vi.fn(async () => ({ hasMore: false, items: [row("fan", "elina")] }));
    const handler = createGetPublicPopularPosts({ rpc, authorize: vi.fn() } as never, { groupsEnabled: true, pageImage: async () => { throw new Error("down"); } });
    expect((await handler(new Request("http://x/api/public/popular-posts"))).status).toBe(200);
  });
});

it('deduplicates stable source and post ID while preserving distinct posts with the same title',async()=>{
 const row={source:'fan',id:'a9600000-0000-4000-8000-000000000001',pageRef:'elina',pageName:'elina',title:'같은 제목',nickname:'팬',createdAt:'2026-11-09T00:00:00Z',likeCount:1,commentCount:0,viewCount:1,asset:null};
 const rpc=vi.fn(async()=>({hasMore:false,items:[row,{...row,viewCount:2},{...row,id:'a9600000-0000-4000-8000-000000000002'},{...row,source:'group'}]}));
 const handler=createGetPublicPopularPosts({rpc,authorize:vi.fn()} as never,{groupsEnabled:true});
 const body=await(await handler(new Request('https://x/api/public/popular-posts'))).json();
 expect(body.items).toHaveLength(3);expect(body.items[0].viewCount).toBe(1);
});

describe("fan-made (Unverified) pages on the home board", () => {
  it("leaves out posts of a fan-made creator page and keeps group posts and official pages", async () => {
    const row = (source: "fan" | "group", id: string, pageRef: string) => ({ source, id, pageRef, pageName: pageRef, title: "글", nickname: "팬", createdAt: "2026-11-09T00:00:00Z", likeCount: 1, commentCount: 0, viewCount: null, asset: null });
    const rpc = vi.fn(async () => ({ items: [row("fan", "a9600000-0000-4000-8000-000000000001", "fan-made"), row("fan", "a9600000-0000-4000-8000-000000000002", "elina"), row("group", "a9600000-0000-4000-8000-000000000003", "fan-made")], hasMore: false }));
    const handler = createGetPublicPopularPosts({ rpc, authorize: vi.fn(), unverifiedCreators: async () => ({ ids: new Set<string>(), slugs: new Set(["fan-made"]) }) } as never, { groupsEnabled: true });
    const body = await (await handler(new Request("http://x/api/public/popular-posts"))).json();
    expect(body.items.map((item: { source: string; pageRef: string }) => `${item.source}:${item.pageRef}`)).toEqual(["fan:elina", "group:fan-made"]);
  });
});

describe("a period with fewer than five posts", () => {
  const id = (n: number) => `a9600000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const row = (n: number, title = `글 ${n}`) => ({ source: "fan" as const, id: id(n), pageRef: "elina", pageName: "엘리나", title, nickname: "팬", createdAt: "2026-12-16T05:25:00Z", likeCount: 0, commentCount: 0, viewCount: 0, asset: null });
  const make = (lists: Record<string, number[]>, blocked: number[] = []) => {
    const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === "read_public_popular_posts_period") return { hasMore: false, items: args.p_page === 1 ? lists[args.p_period as string]!.map(n => row(n, n <= 2 ? "cute" : undefined)) : [] };
      if (name === "popular_post_blocked_keys") return blocked.map(n => `fan:${id(n)}`).filter(key => (args.p_fan_post_ids as string[]).includes(key.slice(4)));
      return {};
    });
    const handler = createGetPublicPopularPosts({ rpc, authorize: vi.fn(async () => ({ appUserId: "11111111-1111-4111-8111-111111111111" })) } as never, { groupsEnabled: true });
    const read = async (query: string, signedIn = false) => (await handler(new Request(`http://x/api/public/popular-posts?${query}`, signedIn ? { headers: { authorization: "Bearer t" } } : {}))).json() as Promise<{ hasMore: boolean; items: { id: string }[] }>;
    const periods = () => rpc.mock.calls.filter(([name]) => name === "read_public_popular_posts_period").map(([, args]) => args.p_period);
    return { read, periods };
  };
  const numbers = (body: { items: { id: string }[] }) => body.items.map(item => Number(item.id.slice(-12)));

  it("keeps today's two posts first and fills up to five from the last 7 days, each post once", async () => {
    // The 7-day list holds today's two posts as well; they are not repeated.
    const { read, periods } = make({ today: [1, 2], week: [3, 1, 4, 2, 5, 6, 7], month: [8] });
    const body = await read("period=today");
    expect(numbers(body)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(numbers(body)).size).toBe(5);
    expect(body.hasMore).toBe(false);
    expect(periods()).toEqual(["today", "week"]);
  });

  it("goes on to the last 30 days when 7 days are still short, and shows what there is when all are short", async () => {
    expect(numbers(await make({ today: [], week: [1, 2], month: [9, 2, 8, 1, 7, 6] }).read("period=today"))).toEqual([1, 2, 9, 8, 7]);
    expect(numbers(await make({ today: [1], week: [1, 2], month: [2, 1, 3] }).read("period=today"))).toEqual([1, 2, 3]);
    expect(numbers(await make({ today: [], week: [1, 2], month: [2, 3, 1, 4, 5, 6] }).read("period=week"))).toEqual([1, 2, 3, 4, 5]);
  });

  it("leaves a period with five or more posts, the 30-day list and later pages as they are", async () => {
    const full = make({ today: [1, 2, 3, 4, 5], week: [6], month: [7] });
    expect(numbers(await full.read("period=today"))).toEqual([1, 2, 3, 4, 5]);
    expect(full.periods()).toEqual(["today"]);
    const month = make({ today: [], week: [], month: [1] });
    expect(numbers(await month.read("period=month"))).toEqual([1]);
    expect(month.periods()).toEqual(["month"]);
    const later = make({ today: [1], week: [2, 3, 4, 5, 6], month: [] });
    expect(numbers(await later.read("period=today&page=2"))).toEqual([]);
    expect(later.periods()).toEqual(["today"]);
  });

  it("fills a signed-in reader's list without posts of blocked writers", async () => {
    const { read } = make({ today: [1, 2], week: [3, 1, 4, 2, 5, 6, 7], month: [] }, [2, 4]);
    expect(numbers(await read("period=today", true))).toEqual([1, 3, 5, 6, 7]);
  });
});
