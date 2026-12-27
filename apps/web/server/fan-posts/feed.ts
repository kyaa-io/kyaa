import "server-only";
import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { celebritySlugSchema } from "@/features/fanpage/domain/community";
import { enterHeavyRead, heavyReadBusy } from "@/server/reliability/owner-read-slots";
import {
  cheerFeedItemSchema,
  fanPostFeedItemSchema,
  feedPageSchema,
  feedSourceSchema,
  noticeFeedItemSchema,
  type FeedItem,
} from "@/features/fan-posts/domain/feed";
import type { ChzzkCheckpoint, ChzzkWindow } from "@/server/chzzk/community";
import type { FanpageDependencies } from "@/server/fanpage/routes";
import { parseNoticeDocument } from "@/server/notice/notice-domain";
import { attachSourceCovers } from "@/server/notice/source-cover";

const contentLocaleSchema = z.enum(["ko", "en"]);
const newsSchema = z.enum(["notice", "artist_post", "chzzk"]);
const dbItemSchema = z.discriminatedUnion("kind", [fanPostFeedItemSchema, cheerFeedItemSchema, noticeFeedItemSchema]);
const dbCursorSchema = z.object({
  rank: z.number().int().min(0).max(2), at: z.iso.datetime({ offset: true }),
  kind: z.enum(["notice", "fan_post", "cheer"]), id: z.uuid(),
}).strict();
const chzzkCursorSchema = z.object({
  offset: z.number().int().min(0).max(999_999_999),
  anchor: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/), count: z.number().int().min(0).max(10),
}).strict();
const cursorSchema = z.object({
  v: z.literal(1), slug: celebritySlugSchema, source: feedSourceSchema, news: newsSchema.nullable(), locale: contentLocaleSchema, mediaOnly: z.boolean().default(false), search: z.string().max(100).default(""),
  db: dbCursorSchema.nullable(), dbDone: z.boolean(), chzzk: chzzkCursorSchema.nullable(), chzzkDone: z.boolean(),
}).strict();
type FeedCursor = z.infer<typeof cursorSchema>;
const dbResultSchema = z.object({
  entries: z.array(z.object({ pinRank: z.number().int().min(0).max(2), item: dbItemSchema }).strict()).max(51),
  hasMore: z.boolean(),
}).strict();

export interface FeedDependencies extends FanpageDependencies {
  chzzkChannel(slug: string, locale: "ko" | "en"): Promise<string | null>;
  readChzzk(channelId: string, checkpoint: ChzzkCheckpoint | null, wanted: number, search?: string): Promise<ChzzkWindow>;
}

const positionSchema = z.object({ total: z.number().int().nonnegative(), before: dbCursorSchema.nullable() }).strict();

const headers = { "cache-control": "private, no-store", vary: "Authorization" };
const response = (value: unknown, status = 200) => Response.json(value, { status, headers });

function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error("FAN_WEB_UNAVAILABLE");
  return result.data;
}

function single(url: URL, name: string): string | null {
  const values = url.searchParams.getAll(name);
  if (values.length > 1) throw new Error("FAN_WEB_INVALID_INPUT");
  return values[0] ?? null;
}

function decodeCursor(value: string | null): FeedCursor | null {
  if (value === null) return null;
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(z.string().min(1).max(2048).parse(value), "base64url").toString("utf8")));
  } catch {
    throw new Error("FAN_WEB_INVALID_INPUT");
  }
}

const encodeCursor = (cursor: FeedCursor) => Buffer.from(JSON.stringify({ ...cursor, mediaOnly: cursor.mediaOnly ? true : undefined, search: cursor.search || undefined })).toString("base64url");
const itemTime = (item: FeedItem) => item.kind === "notice" ? item.publishedAt
  : item.kind === "chzzk" ? `${item.date}T00:00:00.000Z` : item.createdAt;
const itemId = (item: FeedItem) => item.id;

type Candidate = {
  pinRank: number; item: FeedItem; source: "db" | "chzzk"; sourceOrder: number;
  dbCursor?: z.infer<typeof dbCursorSchema>; chzzkAfter?: ChzzkCheckpoint; chzzkHasMore?: boolean;
};

function compare(left: Candidate, right: Candidate) {
  if (left.pinRank !== right.pinRank) return right.pinRank - left.pinRank;
  return compareByTime(left, right);
}

/** Display order: notices are no longer held at the top, every item reads newest first.
 * Paging still follows the database order (`compare`) so cursors never skip or repeat an item. */
function compareByTime(left: Candidate, right: Candidate) {
  const time = Date.parse(itemTime(right.item)) - Date.parse(itemTime(left.item));
  if (time) return time;
  if (left.source === right.source) return left.sourceOrder - right.sourceOrder;
  const kind = right.item.kind.localeCompare(left.item.kind);
  return kind || itemId(right.item).localeCompare(itemId(left.item));
}

function dbCursor(pinRank: number, item: z.infer<typeof dbItemSchema>): z.infer<typeof dbCursorSchema> {
  return { rank: pinRank, at: itemTime(item), kind: item.kind, id: item.id };
}

const reactedSchema = z.array(z.uuid()).max(50);
/** Posts on this page the page's own artist liked or commented on. The mark is extra: when it cannot be read
 * (for example the app is deployed before the function), the board still loads without it. */
async function artistReactedPosts(dependencies: FeedDependencies, postIds: string[]): Promise<ReadonlySet<string>> {
  if (!postIds.length) return new Set();
  try {
    return new Set(reactedSchema.parse(await dependencies.rpc("fan_post_artist_reactions", { p_post_ids: postIds })));
  } catch {
    return new Set();
  }
}
/** Board items (fan posts and cheers) the page's own artist wrote. Extra like the mark above: the board loads without it. */
async function artistAuthoredItems(dependencies: FeedDependencies, ids: string[]): Promise<ReadonlySet<string>> {
  if (!ids.length) return new Set();
  try {
    return new Set(reactedSchema.parse(await dependencies.rpc("fan_feed_artist_authors", { p_ids: ids })));
  } catch {
    return new Set();
  }
}

export function feedFailure(error: unknown) {
  if (error instanceof AuthError) return response({ error: { code: error.status === 401 ? "AUTHENTICATION_REQUIRED" : "FAN_WEB_FORBIDDEN" } }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return response({ error: { code: "FAN_WEB_INVALID_INPUT" } }, 400);
  const code = error instanceof Error ? error.message : "";
  if (code === "FEED_CURSOR_EXPIRED") return response({ error: { code } }, 409);
  if (code === "FAN_WEB_INVALID_INPUT") return response({ error: { code } }, 400);
  if (code === "FAN_WEB_NOT_FOUND") return response({ error: { code } }, 404);
  return response({ error: { code: "FAN_WEB_UNAVAILABLE" } }, 503);
}

export function createFeedHandler(dependencies: FeedDependencies) {
  return async (request: Request, slug: string): Promise<Response> => {
    // A signed-in reader holds one of its account's feed slots until the answer is built (server/reliability/owner-read-slots).
    let release: (() => void) | null = null;
    try {
      celebritySlugSchema.parse(slug);
      const url = new URL(request.url);
      const source = feedSourceSchema.parse(single(url, "source") ?? "all");
      const news = newsSchema.nullable().parse(single(url, "news"));
      const locale = contentLocaleSchema.parse(single(url, "locale") ?? "ko");
      const mediaOnly = z.literal("1").nullable().parse(single(url, "media")) === "1";
      const search = z.string().max(100).parse((single(url, "q") ?? "").trim().normalize("NFC"));
      if (mediaOnly && search) throw new Error("FAN_WEB_INVALID_INPUT");
      const limit = z.coerce.number().int().min(1).max(50).parse(single(url, "limit") ?? 20);
      const cursor = decodeCursor(single(url, "cursor"));
      // A numbered board page: skip `offset` rows and report how many there are. A cursor already says where to start.
      const offset = z.coerce.number().int().min(0).max(100_000).nullable().parse(single(url, "offset"));
      if (offset !== null && (cursor || mediaOnly)) throw new Error("FAN_WEB_INVALID_INPUT");
      if (cursor && (cursor.slug !== slug || cursor.source !== source || cursor.news !== news || cursor.locale !== locale || cursor.mediaOnly !== mediaOnly || cursor.search !== search)) throw new Error("FAN_WEB_INVALID_INPUT");
      const authorization = request.headers.get("authorization");
      const owner = authorization === null ? null : (await dependencies.authorize(authorization)).appUserId;
      if (owner !== null) {
        release = enterHeavyRead("feed", owner);
        if (!release) return heavyReadBusy("feed", headers);
      }
      const includeChzzk = !mediaOnly && source !== "fans" && (news === null || news === "chzzk") && !cursor?.chzzkDone;

      const channelPromise = includeChzzk
        ? dependencies.chzzkChannel(slug, locale).then(value => ({ value, failed: false as const })).catch(() => ({ value: null, failed: true as const }))
        : Promise.resolve({ value: null, failed: false as const });
      // CHZZK posts are not in the database, so a list that mixes them in cannot be counted or entered in the middle.
      if (offset !== null && includeChzzk && (await channelPromise).value) throw new Error("FAN_WEB_INVALID_INPUT");
      const positionPromise = offset === null ? null : dependencies.rpc("read_creator_feed_position", {
        p_app_user_id: owner, p_slug: slug, p_source: source, p_news: news, p_search: search, p_offset: offset, p_locale: locale,
      }).then(value => {
        if (value === null) throw new Error("FAN_WEB_NOT_FOUND");
        return checked(positionSchema, value);
      });
      // The first page needs no starting row, so it never waits for the count and still opens when the count cannot be read.
      const position = offset ? await positionPromise! : null;
      const pastEnd = Boolean(offset && !position!.before);
      const start = cursor?.db ?? position?.before ?? null;
      const dbPromise = cursor?.dbDone || pastEnd ? Promise.resolve({ entries: [], hasMore: false }) : dependencies.rpc("read_unified_creator_feed", {
        p_app_user_id: owner, p_slug: slug, p_source: source, p_news: news,
        p_before_rank: start?.rank ?? null, p_before_at: start?.at ?? null,
        p_before_kind: start?.kind ?? null, p_before_id: start?.id ?? null,
        p_limit: limit + 1, p_locale: locale, ...(mediaOnly ? { p_media_only: true } : {}), ...(search ? { p_search: search } : {}),
      });
      const [rawDb, channel, total] = await Promise.all([
        dbPromise, channelPromise,
        position ? position.total : positionPromise?.then(value => value.total, () => undefined),
      ]);
      const channelId = channel.value;
      if (rawDb === null) throw new Error("FAN_WEB_NOT_FOUND");
      const db = checked(dbResultSchema, rawDb);
      for (const entry of db.entries) {
        if (entry.item.kind === "notice") entry.item.body = parseNoticeDocument(entry.item.body);
      }

      let chzzk: ChzzkWindow | null = null;
      const unavailableSources: "chzzk"[] = [];
      if (channel.failed) unavailableSources.push("chzzk");
      if (includeChzzk && channelId) {
        try {
          chzzk = await dependencies.readChzzk(channelId, cursor?.chzzk ?? null, limit + 1, search);
        } catch (error) {
          if (error instanceof Error && error.message === "FEED_CURSOR_EXPIRED") throw error;
          unavailableSources.push("chzzk");
        }
      }

      const holdUnpinned: (item: z.infer<typeof dbItemSchema>) => boolean = chzzk?.truncated
        ? chzzk.items.length === 0 || chzzk.frontier === null
          ? () => true
          : (item: z.infer<typeof dbItemSchema>) => Date.parse(itemTime(item)) <= Date.parse(chzzk.frontier!)
        : () => false;
      const visibleDb = db.entries.filter(entry => entry.pinRank > 0 || !holdUnpinned(entry.item));

      const candidates: Candidate[] = [
        ...visibleDb.map((entry, sourceOrder) => ({ pinRank: entry.pinRank, item: entry.item, source: "db" as const, sourceOrder,
          dbCursor: dbCursor(entry.pinRank, entry.item) })),
        ...(chzzk?.items.map((entry, sourceOrder) => ({ pinRank: 0, item: { ...entry.item, kind: "chzzk" as const }, source: "chzzk" as const, sourceOrder,
          chzzkAfter: entry.after, chzzkHasMore: entry.hasMore })) ?? []),
      ].sort(compare);
      const selected = candidates.slice(0, limit);
      let nextDbCursor = start;
      let nextChzzkCursor = chzzk?.start ?? cursor?.chzzk ?? null;
      let consumedDb = 0;
      let consumedChzzk = 0;
      let selectedChzzkHasMore = chzzk?.hasMore ?? false;
      for (const entry of selected) {
        if (entry.source === "db") {
          consumedDb += 1;
          nextDbCursor = entry.dbCursor!;
        } else {
          consumedChzzk += 1;
          nextChzzkCursor = entry.chzzkAfter!;
          selectedChzzkHasMore = entry.chzzkHasMore!;
        }
      }
      const dbDone = consumedDb === db.entries.length && !db.hasMore;
      const chzzkDone = unavailableSources.length > 0 || !includeChzzk || !channelId
        || (consumedChzzk === (chzzk?.items.length ?? 0) && !selectedChzzkHasMore);
      const nextCursor = dbDone && chzzkDone ? null : encodeCursor({
        v: 1, slug, source, news, locale, mediaOnly, search, db: nextDbCursor, dbDone,
        chzzk: nextChzzkCursor, chzzkDone,
      });
      const notices = selected.flatMap(entry => entry.item.kind === "notice" ? [entry.item] : []);
      const [reacted, artists, noticeBodies] = await Promise.all([
        artistReactedPosts(dependencies, selected.flatMap(entry => entry.item.kind === "fan_post" ? [entry.item.id] : [])),
        artistAuthoredItems(dependencies, selected.flatMap(entry => entry.item.kind === "fan_post" || entry.item.kind === "cheer" ? [entry.item.id] : [])),
        attachSourceCovers(notices.map(notice => notice.body), (name, args) => dependencies.rpc(name, args)),
      ]);
      const shownBodies = new Map(notices.map((notice, index) => [notice, noticeBodies[index]]));
      const items = [...selected].sort(compareByTime).map(({ item: selectedItem }) => {
        const item = selectedItem.kind === "notice" ? { ...selectedItem, body: shownBodies.get(selectedItem) } : selectedItem;
        const marked = (item.kind === "fan_post" || item.kind === "cheer") && artists.has(item.id) ? { ...item, artist: true } : item;
        return marked.kind === "fan_post" && reacted.has(marked.id) ? { ...marked, artistReacted: true } : marked;
      });
      return response(checked(feedPageSchema, { items, nextCursor, unavailableSources, ...(total === undefined ? {} : { total }) }));
    } catch (error) {
      return feedFailure(error);
    } finally {
      release?.();
    }
  };
}
