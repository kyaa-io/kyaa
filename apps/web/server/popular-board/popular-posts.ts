import "server-only";
import { z } from "zod";
import { type PopularPost, popularPostsPageSchema } from "@/features/popular-board/domain/popular-posts";
import { publicAvatarUrlSchema } from "@/features/profile/domain/avatar";
import { postMediaSchema, postMediaThumbnail } from "@/features/fan-posts/domain/post-thumbnail";
import type { FanpageDependencies } from "@/server/fanpage/routes";
import { feedFailure } from "@/server/fan-posts/feed";

const headers = { "cache-control": "private, no-store", vary: "Authorization" };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });

const avatarsSchema = z.record(z.string(), publicAvatarUrlSchema);
const blockedKeysSchema = z.array(z.string());

type PageImage = (source: "fan" | "group", pageRef: string, locale: "ko" | "en") => Promise<string | null>;

type PublicPage = z.infer<typeof popularPostsPageSchema>;
export type PopularPostCache = Map<string, { expires: number; page: PublicPage }>;

const PAGE_SIZE = 10;
/** Signed-in readers get pages up to this one from the shared list; deeper pages read their own ranked list. */
const SHARED_PAGE_LIMIT = 5;
/** Shared pages read past the requested one to refill rows removed by blocks, before reading the reader's own list. */
const REFILL_PAGES = 2;
/** A period with fewer posts than this is filled up to it from the next wider periods (today, then 7 days, then 30 days). */
const MIN_ROWS = 5;
type Period = "today" | "week" | "month";
const WIDER_PERIODS: Record<Period, readonly Period[]> = { today: ["week", "month"], week: ["month"], month: [] };

const postKey = (item: PopularPost) => `${item.source}:${item.id}`;
const postIds = (items: PopularPost[], source: "fan" | "group") => items.flatMap(item => item.source === source ? [item.id] : []);

export function createGetPublicPopularPosts(dependencies: Pick<FanpageDependencies, "rpc" | "authorize" | "unverifiedCreators">, options: { groupsEnabled: boolean; pageImage?: PageImage; publicCache?: PopularPostCache }) {
  return async (request: Request): Promise<Response> => {
    const query = new URL(request.url).searchParams;
    const locales = query.getAll("locale");
    const pages = query.getAll("page");
    const sorts = query.getAll("sort");
    const periods = query.getAll("period");
    const period = z.enum(["today", "week", "month"]).safeParse(periods[0] ?? "week");
    const sort = z.enum(["likes", "comments", "views", "latest"]).safeParse(sorts[0] ?? "likes");
    const page = z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).pipe(z.number().max(1000)).safeParse(pages[0] ?? "1");
    const locale = z.enum(["ko", "en"]).safeParse(locales[0] ?? "ko");
    if (locales.length > 1 || !locale.success || pages.length > 1 || !page.success || sorts.length > 1 || !sort.success || periods.length > 1 || !period.success) return json({ error: { code: "FAN_WEB_INVALID_INPUT" } }, 400);

    const readPage = async (owner: string | null, pageNo: number, periodName: Period): Promise<PublicPage> => {
      const data = popularPostsPageSchema.safeParse(await dependencies.rpc("read_public_popular_posts_period", { p_app_user_id: owner, p_locale: locale.data, p_page: pageNo, p_include_groups: options.groupsEnabled, p_sort: sort.data, p_period: periodName }));
      if (!data.success) throw new Error("FAN_WEB_UNAVAILABLE");
      // RPC joins can repeat a post; preserve the first ranked row by its stable source and ID.
      const seen = new Set<string>();
      data.data.items = data.data.items.filter(item => { const key = postKey(item); if (seen.has(key)) return false; seen.add(key); return true; });
      // Posts on fan-made (Unverified) creator pages stay on their page and off the home board.
      const unverified = (await dependencies.unverifiedCreators?.())?.slugs;
      if (unverified?.size) data.data.items = data.data.items.filter(item => item.source !== "fan" || !unverified.has(item.pageRef));
      // Each row carries its writer's picture. It is extra: when it cannot be read (the app is deployed before the function) the board still loads.
      const ids = (source: "fan" | "group") => postIds(data.data.items, source);
      const avatarsPending = !data.data.items.length ? {} : Promise.resolve(dependencies.rpc("public_post_author_avatars", { p_fan_post_ids: ids("fan"), p_group_post_ids: ids("group") }))
        .then(value => avatarsSchema.parse(value)).catch(() => ({} as Record<string, string>));
      const { pageImage } = options;
      const pageKeys = [...new Set(data.data.items.map((item) => `${item.source}:${item.pageRef}`))];
      const images = new Map(await Promise.all((pageImage ? pageKeys : []).map(async (key) => {
        const [source, ...ref] = key.split(":");
        return [key, await pageImage!(source as "fan" | "group", ref.join(":"), locale.data).catch(() => null)] as const;
      })));
      const avatars: Record<string, string> = await avatarsPending;
      // The ranked list carries the first photo only. A post without one may still have a video, whose cover is read here;
      // it is extra, like the writer's picture.
      const bare = { ...data.data, items: data.data.items.filter(item => !item.asset) };
      const media = !bare.items.length ? {} : await Promise.resolve(dependencies.rpc("read_public_post_media", { p_actor: null, p_fan_ids: postIds(bare.items, "fan"), p_group_ids: options.groupsEnabled ? postIds(bare.items, "group") : [], p_notice_ids: [], p_locale: locale.data }))
        .then(value => postMediaSchema.parse(value)).catch(() => ({} as z.infer<typeof postMediaSchema>));
      return { ...data.data, items: data.data.items.map(item => {
        const avatarUrl = avatars[postKey(item)];
        const pageImageUrl = images.get(`${item.source}:${item.pageRef}`);
        const thumbnailUrl = item.asset ? null : postMediaThumbnail(media[postKey(item)]);
        return { ...item, ...(avatarUrl && { avatarUrl }), ...(pageImageUrl && { pageImageUrl }), ...(thumbnailUrl && { thumbnailUrl }) };
      }) };
    };

    // The list everyone sees, kept 60 seconds per server process. It has no reader-specific rows.
    const sharedPage = async (pageNo: number, periodName: Period): Promise<PublicPage> => {
      const cache = options.publicCache;
      const key = [options.groupsEnabled, locale.data, sort.data, periodName, pageNo].join(":");
      const hit = cache?.get(key);
      if (hit && hit.expires > Date.now()) return hit.page;
      const result = await readPage(null, pageNo, periodName);
      if (cache) {
        cache.delete(key);
        if (cache.size >= 128) cache.delete(cache.keys().next().value!);
        cache.set(key, { expires: Date.now() + 60_000, page: result });
      }
      return result;
    };

    // A signed-in reader's page is the shared list without posts of writers blocked either way, paged after removal.
    const readerPage = async (owner: string, pending: Promise<PublicPage[]>, pageNo: number, periodName: Period): Promise<PublicPage> => {
      const wanted = pageNo * PAGE_SIZE;
      const items: PopularPost[] = [];
      const seen = new Set<string>();
      let hasMore = true;
      const take = async (list: PublicPage[]) => {
        const rows = list.flatMap(shared => shared.items);
        const blocked = new Set(!rows.length ? [] : blockedKeysSchema.parse(await dependencies.rpc("popular_post_blocked_keys", { p_app_user_id: owner, p_fan_post_ids: postIds(rows, "fan"), p_group_post_ids: postIds(rows, "group") })));
        for (const item of rows) {
          const key = postKey(item);
          if (seen.has(key) || blocked.has(key)) continue;
          seen.add(key);
          items.push(item);
        }
        hasMore = list[list.length - 1].hasMore;
      };
      await take(await pending);
      for (let next = pageNo + 1; items.length < wanted && hasMore && next <= pageNo + REFILL_PAGES; next++) await take([await sharedPage(next, periodName)]);
      if (items.length < wanted && hasMore) return readPage(owner, pageNo, periodName);
      // A full page with more shared rows left reports more, even when every remaining row turns out blocked.
      return { hasMore: items.length > wanted || hasMore, items: items.slice(wanted - PAGE_SIZE, wanted) };
    };

    try {
      const authorization = request.headers.get("authorization");
      const viewer = authorization === null ? null : dependencies.authorize(authorization);
      viewer?.catch(() => undefined);
      const pageOf = async (pageNo: number, periodName: Period): Promise<PublicPage> => {
        if (!viewer) return sharedPage(pageNo, periodName);
        if (pageNo > SHARED_PAGE_LIMIT) return readPage((await viewer).appUserId, pageNo, periodName);
        // Read the shared pages while the sign-in is checked; nothing is answered before it passes.
        const pending = Promise.all(Array.from({ length: pageNo }, (_, index) => sharedPage(index + 1, periodName)));
        pending.catch(() => undefined);
        const owner = (await viewer).appUserId;
        // Until the block read exists (the app is deployed before the function), answer from the reader's own ranked list.
        return readerPage(owner, pending, pageNo, periodName).catch(() => readPage(owner, pageNo, periodName));
      };
      let result = await pageOf(page.data, period.data);
      // A period whose whole list is shorter than MIN_ROWS keeps its own rows first, then takes the top rows of the wider periods, each post once.
      if (page.data === 1) for (const wider of WIDER_PERIODS[period.data]) {
        if (result.items.length >= MIN_ROWS || result.hasMore) break;
        const shown = new Set(result.items.map(postKey));
        const extra = (await pageOf(1, wider)).items.filter(item => !shown.has(postKey(item)));
        result = { hasMore: false, items: [...result.items, ...extra.slice(0, MIN_ROWS - result.items.length)] };
      }
      return json(result);
    } catch (error) {
      return feedFailure(error);
    }
  };
}
