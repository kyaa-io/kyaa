import "server-only";
import { kstMidnightAfter } from "@/server/kst-midnight";
import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import {
  HOME_CREATOR_METRICS, HOME_FAN_METRICS, HOME_GUEST_LIMIT, HOME_RANKING_PERIODS, HOME_RANKING_DEFAULT_LIMIT, HOME_RANKING_LIMIT, PAGE_RANKING_METRICS, RANKING_PERIODS, activeJjinfanChallengesSchema, creatorRankingSchema, homeCreatorRankingSchema, homeFanRankingSchema,
  jjinfanChallengeSchema, pageRankingSchema, platformFanRankingSchema, homeFanProfileLocatorSchema,
} from "@/features/rankings/domain/types";
import { creatorSlugSchema } from "@/features/passport/domain/dukjil-types";

import { newCreatorSchema } from "@/features/rankings/domain/types";
import { HOME_CREATOR_SLOTS, selectNewCreators } from "@/features/rankings/domain/new-creators";

import { signHomeProfileRef } from "./home-profile-ref";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { parseAppLocale } from "@/i18n/locales";

export interface RankingsDependencies {
  profileRefSecret?: string;
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>;
  authorize(authorization: string | null): Promise<{ appUserId: string }>;
  resolveCreatorId(slug: string): Promise<string | null>;
  /** Development only: rebuild the snapshots from a read when they are older than REFRESH_AFTER_MS. Production leaves this off and relies on a scheduler. */
  refreshOnRead?: boolean;
  now?: () => number;
  /** Fan-made (Unverified) creator pages, left out of the home creator lists. Absent: none are left out. */
  unverifiedCreators?: () => Promise<{ slugs: ReadonlySet<string> }>;
}

export const REFRESH_AFTER_MS = 5 * 60 * 1000;
/** The home day table is rewritten on read once its snapshot is this old (20261220010000 ensure_home_rankings). */
export const HOME_REFRESH_MS = 10 * 60 * 1000;
const publicHeaders = { "cache-control": "public, max-age=60, stale-while-revalidate=300" };
const privateHeaders = { "cache-control": "private, no-store", vary: "Authorization" };
/** Platform ranking lists signed out: five rows on the same URL that gives a member twenty or fifty, so no shared cache may keep either answer. */
const guestHeaders = { "cache-control": "private, max-age=60", vary: "Authorization" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STATUS: Record<string, number> = { RANKING_PERIOD_INVALID: 400, RANKING_METRIC_INVALID: 400, CREATOR_NOT_FOUND: 404 };

export function rankingFailure(error: unknown) {
  if (error instanceof AuthError) return Response.json({ error: { code: error.status === 401 ? "AUTHENTICATION_REQUIRED" : "FORBIDDEN" } }, { status: error.status, headers: privateHeaders });
  if (error instanceof z.ZodError || error instanceof SyntaxError) return Response.json({ error: { code: "INVALID_REQUEST" } }, { status: 400, headers: privateHeaders });
  const message = error instanceof Error ? error.message : "";
  const code = Object.keys(STATUS).find((known) => message.includes(known));
  if (code) return Response.json({ error: { code } }, { status: STATUS[code], headers: privateHeaders });
  return Response.json({ error: { code: "RANKING_UNAVAILABLE" } }, { status: 503, headers: privateHeaders });
}

function one(request: Request, key: string) {
  const values = new URL(request.url).searchParams.getAll(key);
  if (values.length > 1) throw new SyntaxError("duplicate query");
  return values[0] ?? null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The fan row's favorite comes with its name in every stored language: the viewer's, then English, then Korean (ko viewers: Korean first), shown by the creator name rule so a non-Korean screen gets no Hangul spelling. */
function favoriteIn(value: unknown, lang: string) {
  const f = obj(value);
  if (typeof f.slug !== "string") return null;
  const names = obj(f.names);
  const name = [names[lang], ...(lang === "ko" ? [names.ko, names.en] : [names.en, names.ko])].find((n): n is string => typeof n === "string" && n.trim() !== "");
  return { slug: f.slug, ...(typeof f.imageUrl === "string" ? { imageUrl: f.imageUrl } : {}), name: creatorName(f.slug, parseAppLocale(lang), name) };
}

/** A creator row's name in the viewer's language: the stored name of a missing English entry is Korean. */
const shownName = (slug: unknown, stored: unknown, lang: string) =>
  typeof slug === "string" && typeof stored === "string" ? creatorName(slug, parseAppLocale(lang), stored) : stored;

/** Home creator lists leave out fan-made (Unverified) pages and number the rest again from 1. */
function withoutUnverified(rows: unknown[], hidden: ReadonlySet<string>) {
  if (!hidden.size) return rows;
  return rows.filter((row) => !hidden.has(String((row as { slug?: unknown }).slug))).map((row, index) => ({ ...(row as object), rank: index + 1 }));
}

export function createRankingsHandlers(deps: RankingsDependencies) {
  const now = deps.now ?? Date.now;
  let lastRefreshAt = 0;
  const run = async (action: () => Promise<Response>) => { try { return await action(); } catch (error) { return rankingFailure(error); } };
  const checked = <T>(schema: z.ZodType<T>, value: unknown): T => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new Error("RANKING_UNAVAILABLE");
    return parsed.data;
  };
  const period = (request: Request) => z.enum(RANKING_PERIODS).parse(one(request, "period") ?? "week");
  // A viewer is optional: without an Authorization header the ranking is public and cacheable; with one it also carries "my" values.
  const viewer = async (request: Request) => {
    const authorization = request.headers.get("authorization");
    if (!authorization) return null;
    // A token that is expired or not yet accepted must not turn a public ranking into an error: answer as a signed-out reader.
    try { return (await deps.authorize(authorization)).appUserId; }
    catch (error) { if (error instanceof AuthError && error.status === 401) return null; throw error; }
  };
  // A request that carried a token never gets a cacheable answer; a signed-out list may stay in that browser for a minute.
  const listHeaders = (request: Request, member: string | null) => (member || request.headers.has("authorization") ? privateHeaders : guestHeaders);
  const stale = (raw: unknown) => {
    const at = obj(raw).computedAt;
    return typeof at !== "string" || now() - Date.parse(at) > REFRESH_AFTER_MS;
  };
  // Dev only. A period with no scores has no snapshot (computedAt null), so a per-process throttle keeps an empty ranking from refreshing on every read.
  const readFresh = async (name: string, args: Record<string, unknown>) => {
    const raw = await deps.rpc(name, args);
    if (!deps.refreshOnRead || !stale(raw) || now() - lastRefreshAt < REFRESH_AFTER_MS) return raw;
    lastRefreshAt = now();
    await deps.rpc("refresh_ranking_snapshots", {});
    return deps.rpc(name, args);
  };
  // Home day table (decision 2026-11-08 08:25): every environment builds the day on read. An answer not from today (KST) asks the database to build
  // today once (it locks and checks again, so concurrent first readers build once) and is read again. Later reads of the day only read.
  const kstDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now()));
  // Ranking stage 2: a snapshot of today younger than ten minutes is read as is (one call). Otherwise ensure_home_rankings builds the missing day
  // or rewrites an old one; only a build (or a day another reader built while this one waited) is read again. Busy, waiting and failed keep the first read.
  const readHome = async (name: string, args: Record<string, unknown>) => {
    const raw = await deps.rpc(name, args);
    const head = obj(raw);
    const today = kstDay();
    if (head.builtDay === today && typeof head.computedAt === "string" && now() - Date.parse(head.computedAt) <= HOME_REFRESH_MS) return raw;
    const ensured = obj(await deps.rpc("ensure_home_rankings", {}));
    const otherBuilt = ensured.built === false && !ensured.busy && !ensured.waiting && !ensured.failed && head.builtDay !== today;
    return ensured.built === true || otherBuilt ? deps.rpc(name, args) : raw;
  };
  const platformFollowers = async (slugs: unknown[]): Promise<Record<string, unknown>> => {
    try { return obj(await deps.rpc("read_celebrity_platform_followers", { p_slugs: slugs.filter((slug): slug is string => typeof slug === "string") })); }
    catch { return {}; }
  };
  // Passports issued, stamps issued and 찐팬 인증 per creator (20270116070000), read on their own like the follower counts. A failed read leaves the rows without them.
  const rankStats = async (slugs: unknown[]): Promise<Record<string, unknown>> => {
    try { return obj(await deps.rpc("read_creator_rank_stats", { p_slugs: slugs.filter((slug): slug is string => typeof slug === "string") })); }
    catch { return {}; }
  };
  const locale = (request: Request) => z.string().regex(/^[A-Za-z-]{2,12}$/).parse(one(request, "locale") ?? "ko");
  const celebrity = async (idOrSlug: string) => {
    if (UUID.test(idOrSlug)) return idOrSlug;
    const id = await deps.resolveCreatorId(creatorSlugSchema.parse(idOrSlug));
    if (!id) throw new Error("CREATOR_NOT_FOUND");
    return id;
  };

  const unverifiedSlugs = async () => (await deps.unverifiedCreators?.())?.slugs ?? new Set<string>();

  return {
    creators: (request: Request) => run(async () => {
      const p = period(request);
      // metric=fans: creators by fan count (home card, D3). The count has no period and no viewer value; the answer keeps the same shape.
      if (z.enum(["hearts", "fans"]).parse(one(request, "metric") ?? "hearts") === "fans") {
        const limit = z.coerce.number().int().min(1).max(50).parse(one(request, "limit") ?? "10");
        const member = await viewer(request);
        const fans = obj(await deps.rpc("read_creator_fan_ranking", { p_locale: locale(request), p_limit: member ? limit : Math.min(limit, HOME_GUEST_LIMIT) }));
        const rows = withoutUnverified(arr(fans.rows), await unverifiedSlugs()).map((row) => {
          const r = obj(row);
          return { rank: r.rank, slug: r.slug, name: shownName(r.slug, r.name, locale(request)), imageUrl: r.imageUrl ?? null, score: r.score, jjinfanCount: r.jjinfanCount, myHearts: null };
        });
        const body = checked(creatorRankingSchema, { period: p, periodStart: "1970-01-01", computedAt: null, rows });
        return Response.json({ ...body, metric: "fans" }, { headers: listHeaders(request, member) });
      }
      const appUserId = await viewer(request);
      const raw = obj(await readFresh("read_creator_ranking", { p_period: p, p_viewer: appUserId, p_locale: locale(request) }));
      // The database answers every creator; signed out, the list stops at five.
      const rows = withoutUnverified(arr(raw.rows), await unverifiedSlugs()).slice(0, appUserId ? undefined : HOME_GUEST_LIMIT).map((row) => {
        const r = obj(row);
        return { rank: r.rank, slug: r.slug, name: shownName(r.slug, r.name, locale(request)), imageUrl: r.imageUrl ?? null, score: r.score, jjinfanCount: r.jjinfanCount, myHearts: appUserId ? (r.myHearts ?? 0) : null };
      });
      const body = checked(creatorRankingSchema, { period: p, periodStart: raw.periodStart, computedAt: raw.computedAt ?? null, rows });
      return Response.json(body, { headers: listHeaders(request, appUserId) });
    }),
    // Platform top fans across every creator. Rows are rebuilt from named fields so a new database key never reaches the client.
    fans: (request: Request) => run(async () => {
      const p = period(request);
      const limit = z.coerce.number().int().min(1).max(50).parse(one(request, "limit") ?? "10");
      const appUserId = await viewer(request);
      const raw = obj(await readFresh("read_platform_fan_ranking", { p_period: p, p_viewer: appUserId, p_limit: appUserId ? limit : Math.min(limit, HOME_GUEST_LIMIT) }));
      const me = obj(raw.me);
      const rows = arr(raw.rows).map((row) => {
        const r = obj(row);
        return { rank: r.rank, score: r.score, nickname: r.nickname, characterId: r.characterId, tier: r.tier ?? null, isMe: appUserId !== null && r.isMe === true };
      });
      const body = checked(platformFanRankingSchema, {
        period: p, periodStart: raw.periodStart, computedAt: raw.computedAt ?? null, rows,
        me: appUserId && raw.me ? { rank: me.rank, score: me.score, inTop: me.inTop === true } : null,
      });
      return Response.json(body, { headers: listHeaders(request, appUserId) });
    }),
    page: (request: Request, idOrSlug: string) => run(async () => {
      const p = period(request);
      const metric = z.enum(PAGE_RANKING_METRICS).parse(one(request, "metric") ?? "hearts");
      const appUserId = await viewer(request);
      const id = await celebrity(idOrSlug);
      // The 덕질 week board is the last seven days, five branches added up: its own read also settles last week's and last month's badges.
      const fanRank = metric === "dukjil" && p === "week";
      const raw = obj(fanRank
        ? await deps.rpc("read_page_fan_rank", { p_celebrity: id, p_viewer: appUserId })
        : await readFresh("read_page_ranking", { p_celebrity: id, p_kind: metric === "hearts" ? "fan_contribution" : "dukjil", p_period: p, p_viewer: appUserId }));
      const me = obj(raw.me);
      // Fan ids stay on the server: the public rows carry only rank, score, nickname, avatar and whether the row is the viewer.
      const rows = arr(raw.rows).map((row) => {
        const r = obj(row);
        return { rank: r.rank, score: r.score, nickname: r.nickname, characterId: r.characterId, isMe: appUserId !== null && r.subjectId === appUserId, ...(fanRank ? { ranks: r.ranks, badge: r.badge } : {}) };
      });
      const body = checked(pageRankingSchema, {
        metric, period: p, periodStart: raw.periodStart, computedAt: raw.computedAt ?? null, rows,
        me: raw.me ? { rank: me.rank, score: me.score, inTop: me.inTop === true, ...(fanRank ? { ranks: me.ranks, above: me.above } : {}) } : null,
        ...(fanRank ? { total: raw.total } : {}),
        ...(raw.available === false ? { available: false } : {}),
      });
      return Response.json(body, { headers: appUserId || request.headers.has("authorization") ? privateHeaders : publicHeaders });
    }),
    // Home card and the full ranking page by day (C3, ranking stage 2). fans: hearts (default) or points earned; creators: 찐팬 (default), hearts or page likes.
    // Movement against the previous built day. Up to 50 rows for a member, ten signed out. Profile refs are signed-in only.
    home: (request: Request) => run(async () => {
      const basis = (day: unknown) => ({ period: "day" as const, closesAt: typeof day === "string" ? kstMidnightAfter(day) : null, fetchedAt: new Date().toISOString() });
      const head = (raw: Json, metric: string) => ({
        day: raw.day ?? null, computedAt: raw.computedAt ?? null, comparable: raw.comparable === true, ...basis(raw.day),
        state: raw.state, today: raw.today, previousDay: raw.previousDay, failedAt: raw.failedAt, metric,
      });
      const kind = z.enum(["fans", "creators"]).parse(one(request, "kind") ?? "fans");
      const limit = z.coerce.number().int().min(1).max(HOME_RANKING_LIMIT).parse(one(request, "limit") ?? String(HOME_RANKING_DEFAULT_LIMIT));
      const lang = locale(request);
      // period=day|week ranks hearts gained today or over the last seven days (20261221010000); the default is the cumulative list. A period list is by hearts only.
      const period = z.enum(HOME_RANKING_PERIODS).parse(one(request, "period") ?? "all");
      if (kind === "creators") {
        // likes (20261222140000): page likes in the period, any period. fans (default) and hearts are the older lists (hearts only for a period).
        const asked = z.enum(HOME_CREATOR_METRICS).parse(one(request, "metric") ?? "fans");
        const metric = asked === "likes" || period === "all" ? asked : "hearts";
        const member = await viewer(request);
        const creatorLimit = member ? limit : Math.min(limit, 10);
        const raw = obj(metric === "likes"
          ? await readHome("read_home_creator_ranking_v3", { p_locale: lang, p_period: period, p_limit: creatorLimit })
          : period === "all"
          ? await readHome("read_home_creator_ranking_v2", { p_locale: lang, p_metric: metric, p_limit: creatorLimit })
          : await readHome("read_home_creator_ranking_period", { p_locale: lang, p_period: period, p_limit: creatorLimit }));
        const hidden = await unverifiedSlugs();
        const ranked = withoutUnverified(arr(raw.rows), hidden);
        const includeNew = metric === "likes" && limit === HOME_CREATOR_SLOTS && one(request, "includeNew") === "1";
        const newCreators = includeNew ? await deps.rpc("read_home_new_creators", {
          p_locale: lang,
          p_top_slugs: ranked.slice(0, HOME_CREATOR_SLOTS - 2).map((row) => obj(row).slug),
        }).then((value) => {
          const candidates = z.array(newCreatorSchema).parse(value).filter(({ slug }) => !hidden.has(slug));
          return selectNewCreators(ranked.map((row) => ({ slug: String(obj(row).slug) })), candidates).map((creator) => ({ ...creator, name: creatorName(creator.slug, parseAppLocale(lang), creator.name) }));
        }).catch(() => []) : undefined;
        const rows = ranked.map((row) => {
          const r = obj(row);
          return { rank: r.rank, slug: r.slug, name: shownName(r.slug, r.name, lang), imageUrl: r.imageUrl ?? null, score: r.score, hearts: r.hearts, points: r.points ?? null, fans: r.fans, liveNow: r.liveNow === true, isNew: r.isNew === true, challenge: r.challenge === true, delta: r.delta ?? null, weekGain: r.weekGain ?? null, dayGain: r.dayGain ?? null,
            ...(metric === "likes" ? { likes: r.likes, totalLikes: r.totalLikes } : {}) };
        });
        // Platform follower counts (20261227150001) are read on their own, so the three ranking functions stay as they are. A failed read leaves the rows without them.
        const slugs = rows.map((row) => row.slug);
        const [platforms, stats] = rows.length ? await Promise.all([platformFollowers(slugs), rankStats(slugs)]) : [{}, {}];
        const statsOf = (slug: unknown) => {
          const s = obj(stats[String(slug)]);
          return stats[String(slug)] ? { stats: { passports: s.passports, stamps: s.stamps, proofs: s.proofs } } : {};
        };
        return Response.json(checked(homeCreatorRankingSchema, { ...head(raw, metric), newCreators, weekGainDays: raw.weekGainDays ?? null, rows: rows.map((row) => ({ ...row, ...(platforms[String(row.slug)] ? { platforms: platforms[String(row.slug)] } : {}), ...statsOf(row.slug) })) }), { headers: includeNew ? privateHeaders : listHeaders(request, member) });
      }
      // points (20261222140000) and stamps (20270117930100): points earned or stamps collected in the period, any period. hearts (default) is the older list;
      // a period list asked without either is by hearts.
      const asked = z.enum(HOME_FAN_METRICS).parse(one(request, "metric") ?? "hearts");
      const metric = asked !== "hearts" || period === "all" ? asked : "hearts";
      const appUserId = await viewer(request);
      const fanLimit = appUserId ? limit : Math.min(limit, 10);
      const raw = obj(metric === "stamps"
        ? await readHome("read_home_fan_ranking_stamps", { p_viewer: appUserId, p_period: period, p_limit: fanLimit })
        : metric === "points"
        ? await readHome("read_home_fan_ranking_v3", { p_viewer: appUserId, p_period: period, p_limit: fanLimit })
        : period === "all"
        ? await readHome("read_home_fan_ranking_v2", { p_viewer: appUserId, p_metric: metric, p_limit: fanLimit })
        : await readHome("read_home_fan_ranking_period", { p_viewer: appUserId, p_period: period, p_limit: fanLimit }));
      const me = obj(raw.me);
      const rawRows = arr(raw.rows);
      const firstScore = obj(rawRows[0]).score;
      const myGap = metric === "stamps" && typeof firstScore === "number" && typeof me.score === "number"
        ? Math.max(0, firstScore - me.score) : undefined;
      const rows = rawRows.map((row) => {
        const r = obj(row);
        const isMe = appUserId !== null && r.isMe === true;
        const privateStampRow = metric === "stamps" && !isMe;
        return { rank: r.rank, score: privateStampRow && period !== "all" ? null : r.score, hearts: r.hearts, points: r.points ?? null, fans: r.fans, isNew: r.isNew === true, nickname: r.nickname, characterId: r.characterId, tier: r.tier ?? null, stage: r.stage,
          isMe, delta: r.delta ?? null, favorite: favoriteIn(r.favorite, lang),
          weekGain: privateStampRow ? null : r.weekGain ?? null,
          dayGain: privateStampRow ? null : r.dayGain ?? null,
          ...(metric === "points" ? { tickets: r.tickets, totalPoints: r.totalPoints, attendanceDays: r.attendanceDays, posts: r.posts } : {}),
          ...(metric === "stamps" ? { tickets: r.tickets, attendanceDays: r.attendanceDays, posts: r.posts } : {}),
          ...(appUserId ? { profileRef: signHomeProfileRef(checked(homeFanProfileLocatorSchema, r.profileRef), appUserId, deps.profileRefSecret) } : {}) };
      });
      const body = checked(homeFanRankingSchema, {
        ...head(raw, metric), weekGainDays: raw.weekGainDays ?? null, rows,
        me: appUserId && raw.me ? { gapToFirst: myGap, rank: me.rank, score: me.score, hearts: me.hearts, points: me.points ?? null, inTop: me.inTop === true, delta: me.delta ?? null } : null,
      });
      return Response.json(body, { headers: listHeaders(request, appUserId) });
    }),
    // 찐팬 100 challenges switched on (C7): home module, card tags. Public and the same for everyone.
    challenges: (request: Request) => run(async () => {
      const raw = obj(await deps.rpc("read_active_jjinfan_challenges", { p_locale: locale(request), p_limit: 10 }));
      const items = arr(raw.items).map((item) => {
        const r = obj(item);
        return { slug: r.slug, name: shownName(r.slug, r.name, locale(request)), imageUrl: r.imageUrl ?? null, title: r.title, description: r.description ?? "", endsOn: r.endsOn ?? null, count: r.count, hearts: r.hearts, target: r.target };
      });
      return Response.json(checked(activeJjinfanChallengesSchema, { items }), { headers: publicHeaders });
    }),
    challenge: (_request: Request, idOrSlug: string) => run(async () => {
      const id = await celebrity(idOrSlug);
      const raw = await deps.rpc("read_jjinfan_gauge", { p_celebrity: id });
      return Response.json(checked(jjinfanChallengeSchema, raw), { headers: publicHeaders });
    }),
  };
}
