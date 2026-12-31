import "server-only";
import { rateBucketHashes } from "@/server/analytics/product-event-route";
import { kstMidnightAfter } from "@/server/kst-midnight";
import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import {
  DUKJIL_ATTENDANCE_MAX_CREATORS, attendanceRequestSchema, attendanceResultSchema, dukjilAttendanceListSchema, creatorSlugSchema, dukjilCatalogResponseSchema, dukjilCheerResultSchema, dukjilTodaySchema, dukjilActionResultSchema,
} from "@/features/passport/domain/dukjil-types";
import { resolveCreatorId, resolveCreatorIds } from "./creator-id";
import { boundedJson, CertificationBodyError } from "@/server/certification/certification-http";
import { adRewardRequestSchema, adRewardResultSchema, adRewardTodaySchema } from "@/features/home/domain/ad-reward";
import { OPEN_EARN_ACTIONS, viewEarnRequestSchema } from "@/features/dukjil/domain/view-earn";

export interface DukjilDependencies {
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>;
  authorize(authorization: string | null): Promise<{ appUserId: string }>;
  resolveCreatorId?(slug: string): Promise<string | null>;
  resolveCreatorIds?(slugs: string[]): Promise<Map<string, string>>;
  resolveOwnedPassportCreator?(passportId: string, appUserId: string): Promise<string | null>;
}

const privateHeaders = { "cache-control": "private, no-store", vary: "Authorization" };
const publicHeaders = { "cache-control": "public, max-age=60, stale-while-revalidate=300" };

const STATUS: Record<string, number> = {
  DUKJIL_DAILY_LIMIT: 429, UNKNOWN_ACTION: 400, POLICY_INACTIVE: 409, PASSPORT_REQUIRED: 403, SOURCE_REUSED: 409,
  DUKJIL_CONTENT_TOO_SHORT: 422, DUKJIL_DUPLICATE_BODY: 409, DUKJIL_REPEAT_TARGET: 409, FAN_WEB_ACTIVE_ACCOUNT_REQUIRED: 403, DUKJIL_PARAMS_INVALID: 400, DUKJIL_CELEBRITY_REQUIRED: 400, DUKJIL_ATTENDANCE_MOVED: 409,
  COMMUNITY_STAMP_WALLET_NOT_READY: 409, COMMUNITY_STAMP_NOT_FOUND: 404, GROUP_WALLET_REQUEST_CONFLICT: 409, GROUP_WALLET_INVALID: 400, CREATOR_NOT_FOUND: 404,
  DUKJIL_FAVORITE_REQUIRED: 409, ACCOUNT_INACTIVE: 403,
  PASSPORT_NOT_FOUND: 404, PASSPORT_PAGE_NOT_COMPLETE: 409, PASSPORT_CLAIM_LOCKED_UNTIL_JJINFAN: 403, STAMP_KIND_UNKNOWN: 400, STAMP_NOT_FOUND: 404, ALREADY_REVOKED: 409, ADMIN_REQUIRED: 403, DUKJIL_EFFECTIVE_FROM_INVALID: 400,
  // heart claim behind the rewarded ad (20261223100000): the ticket exchange's codes and statuses
  GROUP_WALLET_AD_SESSION_REQUIRED: 400, GROUP_WALLET_AD_SESSION_INVALID: 409, GROUP_WALLET_AD_RATE_LIMITED: 429, GROUP_WALLET_AD_GATE_CLOSED: 403, GROUP_WALLET_AD_CONFIG_MISSING: 503,
};

export function dukjilFailure(error: unknown) {
  if (error instanceof AuthError) return Response.json({ error: { code: error.status === 401 ? "AUTHENTICATION_REQUIRED" : "FORBIDDEN" } }, { status: error.status, headers: privateHeaders });
  if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof CertificationBodyError) return Response.json({ error: { code: "INVALID_REQUEST" } }, { status: 400, headers: privateHeaders });
  const message = error instanceof Error ? error.message : "";
  const code = Object.keys(STATUS).find((known) => message.includes(known));
  // B3 §5.1: the cheer's two refusals the screen acts on (pick a favorite; the account cannot earn) keep plain names.
  if (code === "DUKJIL_FAVORITE_REQUIRED") return Response.json({ error: { code: "favorite_required" } }, { status: 409, headers: privateHeaders });
  if (code === "ACCOUNT_INACTIVE") return Response.json({ error: { code: "account_restricted" } }, { status: 403, headers: privateHeaders });
  if (code) return Response.json({ error: { code } }, { status: STATUS[code], headers: privateHeaders });
  return Response.json({ error: { code: "DUKJIL_UNAVAILABLE" } }, { status: 503, headers: privateHeaders });
}

function one(request: Request, key: string) {
  const values = new URL(request.url).searchParams.getAll(key);
  if (values.length > 1) throw new SyntaxError("duplicate query");
  return values[0] ?? null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const int = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);

// DB shape { active, version, rules:{ actions:{ key:{ points|pointsMin, pointCap:{per,max}, stamp:{kind} ... } } }, missionBook }
// -> public shape { version, rules:{ key:{ points, dailyLimit, stamp } }, missionBook }. { active:false } or null -> the empty catalog.
export function adaptCatalog(raw: unknown) {
  const c = obj(raw);
  if (c.active !== true) return { version: null, rules: {}, missionBook: null };
  const rules: Record<string, Json> = {};
  for (const [key, value] of Object.entries(obj(obj(c.rules).actions))) {
    const r = obj(value), cap = obj(r.pointCap), stamp = obj(r.stamp);
    rules[key] = {
      ...r,
      points: int(r.points) ?? int(r.firstPoints) ?? int(r.pointsMin) ?? 0,
      dailyLimit: cap.per === "user_day" ? (int(cap.max) ?? null) : null,
      stamp: typeof stamp.kind === "string" ? stamp.kind : null,
    };
  }
  return { version: c.version, rules, missionBook: c.missionBook ?? null };
}

export function createDukjilHandlers(deps: DukjilDependencies) {
  const run = async (action: () => Promise<Response>) => { try { return await action(); } catch (error) { return dukjilFailure(error); } };
  const checked = <T>(schema: z.ZodType<T>, value: unknown): T => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new Error("DUKJIL_UNAVAILABLE");
    return parsed.data;
  };
  return {
    catalog: (request: Request) => run(async () => {
      z.string().regex(/^[A-Za-z-]{2,12}$/).parse(one(request, "locale") ?? "ko");
      // read_dukjil_catalog() takes no arguments and returns { active:false } or { active:true, version, rules:{ actions:{...} }, missionBook }.
      // The locale is validated but unused: translating rule text is a UI concern.
      const raw = await deps.rpc("read_dukjil_catalog", {});
      return Response.json(checked(dukjilCatalogResponseSchema, adaptCatalog(raw)), { headers: publicHeaders });
    }),
    today: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      // Contract §15: read_dukjil_today(p_user, p_celebrity) already returns the public shape; it is passed through unchanged.
      const slug = one(request, "creator");
      let celebrity: string | null = null;
      if (slug !== null) {
        celebrity = await (deps.resolveCreatorId ?? resolveCreatorId)(creatorSlugSchema.parse(slug));
        if (!celebrity) throw new Error("CREATOR_NOT_FOUND");
      }
      const raw = await deps.rpc("read_dukjil_today", { p_user: appUserId, p_celebrity: celebrity });
      const today = checked(dukjilTodaySchema, raw);
      const resetAt = kstMidnightAfter(today.kstDate);
      return Response.json(resetAt ? { ...today, resetAt } : today, { headers: privateHeaders });
    }),
    attendanceList: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const param = one(request, "creators");
      const requested = (param ?? "").split(",").filter((part) => part !== "");
      if (requested.length === 0 || requested.length > DUKJIL_ATTENDANCE_MAX_CREATORS) throw new SyntaxError("creators out of range");
      const slugs = [...new Set(requested.map((slug) => creatorSlugSchema.parse(slug)))];
      const ids = await (deps.resolveCreatorIds ?? resolveCreatorIds)(slugs);
      const byId = new Map<string, string>();
      for (const slug of slugs) { const id = ids.get(slug); if (id) byId.set(id, slug); }
      // Unknown slugs are left out of the result.
      const raw = obj(await deps.rpc("read_dukjil_attendance", { p_user: appUserId, p_celebrities: [...byId.keys()] }));
      const items = (Array.isArray(raw.items) ? raw.items : []).flatMap((item) => {
        const row = obj(item), creatorSlug = byId.get(String(row.celebrityId));
        return creatorSlug ? [{ ...row, creatorSlug }] : [];
      });
      return Response.json(checked(dukjilAttendanceListSchema, { kstDate: raw.kstDate, items }), { headers: privateHeaders });
    }),
    // POST /api/me/dukjil/cheer (B3 §5.1): today's cheer for the member's favorite. No body: the database picks the favorite and keys
    // the cheer on the member and the KST day, so a second tap replays with earned 0.
    cheer: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const raw = obj(await deps.rpc("cheer_dukjil_favorite", { p_user: appUserId }));
      return Response.json(checked(dukjilCheerResultSchema, { earned: raw.earned, stamped: raw.stamped, replayed: raw.replayed, celebrity: { slug: raw.celebritySlug } }), { headers: privateHeaders });
    }),
    dailyBuyToday: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const today = await deps.rpc("read_daily_buy_rewards_today", { p_actor: appUserId });
      return Response.json(checked(adRewardTodaySchema, today), { headers: privateHeaders });
    }),
    dailyBuy: (request: Request, enabled: boolean, rateSecret: string) => run(async () => {
      const { itemId, clickId, locale } = z.object({
        itemId: z.uuid(), clickId: z.uuid(), locale: z.enum(["ko", "en"]),
      }).strict().parse(await boundedJson(request, 1024));
      const actor = request.headers.has("authorization") ? await deps.authorize(request.headers.get("authorization")) : null;
      // No anonymous session in this payload. Rotating click IDs must never create new holders.
      const buckets = rateBucketHashes(rateSecret, request, actor, null);
      if (buckets) {
        for (const scope of ["ip", "holder"] as const) {
          const allowed = await deps.rpc("consume_product_event_rate_budget", { p_bucket_hash: buckets[scope], p_scope: scope });
          if (allowed !== true) return new Response(null, { status: 204, headers: privateHeaders });
        }
      }
      const result = await deps.rpc("record_daily_buy_click", {
        p_actor: actor?.appUserId ?? null, p_item: itemId, p_click: clickId, p_locale: locale, p_enabled: enabled,
      });
      return Response.json(checked(adRewardResultSchema, result), { headers: privateHeaders });
    }),
    // GET /api/me/dukjil/ad-reward: the ad banners already paid today and what is left of the 10.
    adRewardToday: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      return Response.json(checked(adRewardTodaySchema, await deps.rpc("read_ad_click_rewards_today", { p_actor: appUserId })), { headers: privateHeaders });
    }),
    // POST /api/me/dukjil/ad-reward { bannerId }: a click on an ad banner. The database checks the banner, the day's key and the limit;
    // a refusal is an answer with points 0, not an error, so the link the member clicked is never the thing that fails.
    adReward: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const { bannerId } = adRewardRequestSchema.parse(await boundedJson(request, 1024));
      return Response.json(checked(adRewardResultSchema, await deps.rpc("record_ad_click_reward", { p_actor: appUserId, p_banner: bannerId })), { headers: privateHeaders });
    }),
    // POST /api/me/dukjil/view-earn { kind, id }: the member opened a post or a chat room. The database checks that this member can
    // read it and owns every limit; a refusal is an answer with points 0, so reading never fails because of the reward.
    viewEarn: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const { kind, id } = viewEarnRequestSchema.parse(await boundedJson(request, 1024));
      return Response.json(checked(dukjilActionResultSchema, await deps.rpc("record_view_room_earn", { p_actor: appUserId, p_action: OPEN_EARN_ACTIONS[kind], p_source: id })), { headers: privateHeaders });
    }),
    attendAll: (request: Request) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const { creators } = z.object({
        creators: z.array(creatorSlugSchema).max(DUKJIL_ATTENDANCE_MAX_CREATORS),
      }).strict().parse(await boundedJson(request, 8192));
      const slugs = [...new Set(creators)];
      const ids = await (deps.resolveCreatorIds ?? resolveCreatorIds)(slugs);
      const items = [];
      for (const slug of slugs) {
        try {
          const celebrity = ids.get(slug);
          if (!celebrity) throw new Error("CREATOR_NOT_FOUND");
          const raw = await deps.rpc("attend_creator", { p_user: appUserId, p_celebrity: celebrity, p_request_key: crypto.randomUUID() });
          const result = checked(attendanceResultSchema, raw);
          items.push({ slug, ok: true, replayed: result.replayed, points: result.replayed ? 0 : result.points });
        } catch {
          items.push({ slug, ok: false });
        }
      }
      return Response.json({ items }, { headers: privateHeaders });
    }),
    attend: (request: Request, creatorSlug: string) => run(async () => {
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const creator = creatorSlugSchema.parse(creatorSlug);
      const body = attendanceRequestSchema.parse(await boundedJson(request, 1024));
      const celebrity = await (deps.resolveCreatorId ?? resolveCreatorId)(creator);
      if (!celebrity) throw new Error("CREATOR_NOT_FOUND");
      const raw = await deps.rpc("attend_creator", { p_user: appUserId, p_celebrity: celebrity, p_request_key: body.requestKey });
      return Response.json(checked(attendanceResultSchema, raw), { headers: privateHeaders });
    }),
  };
}
