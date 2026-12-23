import "server-only";
import { z } from "zod";
import { celebritySlugSchema } from "@/features/fanpage/domain/community";
import { postReactionInputSchema } from "@/features/fan-posts/domain/content";
import { homeNoticeParticipationSchema, homeNoticeCommentSchema, homeNoticeCommentInputSchema, homeNoticeCommentWriteSchema } from "@/features/home/domain/home-notice-participation";
import { WAVE_ROUND_TWO_NOTICE, waveLikeOpen } from "@/features/wave-volunteer/meetings";
import { boundedJson } from "@/server/certification/certification-http";
import { contentFailure } from "@/server/fan-posts/routes";
import { fanpageJson, type FanpageDependencies } from "@/server/fanpage/routes";
import { awardDukjilActionDetailed, dukjilBodyParams, dukjilWriteReward, type DukjilAwardInput } from "@/server/dukjil/award";

const cursorSchema = z.object({ at: z.iso.datetime({ offset: true }), id: z.uuid() }).strict();
const pageSchema = z.object({ items: z.array(homeNoticeCommentSchema).max(20), hasMore: z.boolean() }).strict();
function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error("FAN_WEB_INVALID_RESPONSE");
  return result.data;
}

export function createHomeNoticeParticipationHandlers(deps: Pick<FanpageDependencies, "authorize" | "rpc"> & { now?: () => number }) {
  const owner = async (request: Request, optional = false) => optional && !request.headers.has("authorization") ? null : (await deps.authorize(request.headers.get("authorization"))).appUserId;
  // A pop-up tour's notice pays the fan board's reaction and comment points through the tour's host fan page; other notices pay nothing.
  // Never throws: the like or the comment already happened.
  const award = async (appUserId: string, slug: string, action: Pick<DukjilAwardInput, "actionKey" | "sourceKey" | "params">) => {
    try {
      const host = await deps.rpc("popup_stamp_notice_host", { p_notice_slug: slug });
      if (typeof host !== "string") return {};
      return dukjilWriteReward(await awardDukjilActionDetailed(deps, { appUserId, creatorSlug: host, ...action }));
    } catch { return {}; }
  };
  const run = async (action: () => Promise<Response>) => { try { return await action(); } catch (error) { return contentFailure(error); } };
  return {
    participation: (request: Request, slug: string) => run(async () => {
      celebritySlugSchema.parse(slug);
      const result = await deps.rpc("read_home_notice_participation", { p_slug: slug, p_app_user_id: await owner(request, true) });
      if (!result) throw new Error("FAN_WEB_NOT_FOUND");
      return fanpageJson(checked(homeNoticeParticipationSchema, result));
    }),
    comments: (request: Request, slug: string) => run(async () => {
      celebritySlugSchema.parse(slug);
      const appUserId = await owner(request, request.method === "GET");
      if (request.method === "POST") {
        const input = homeNoticeCommentInputSchema.parse(await boundedJson(request, 8192));
        const result = await deps.rpc("post_home_notice_comment", { p_slug: slug, p_app_user_id: appUserId, p_body: input.body, p_idempotency_key: input.idempotencyKey });
        const written = checked(homeNoticeCommentWriteSchema, result);
        const reward = written.replayed || !appUserId ? {} : await award(appUserId, slug, { actionKey: "comment", sourceKey: written.id, params: { ...dukjilBodyParams(input.body), isReply: false, targetKey: `home-notice:${slug}` } });
        return fanpageJson({ ...written, ...reward });
      }
      const query = new URL(request.url).searchParams;
      if (query.getAll("cursor").length > 1 || query.getAll("locale").length > 1) throw new SyntaxError();
      const locale = z.enum(["ko", "en"]).parse(query.get("locale") ?? "ko");
      const value = query.get("cursor");
      const cursor = value ? cursorSchema.parse(JSON.parse(Buffer.from(z.string().max(240).parse(value), "base64url").toString("utf8"))) : null;
      const result = await deps.rpc("read_home_notice_comments", { p_slug: slug, p_app_user_id: appUserId, p_locale: locale, p_before: cursor?.at ?? null, p_before_id: cursor?.id ?? null });
      if (!result) throw new Error("FAN_WEB_NOT_FOUND");
      const page = checked(pageSchema, result), last = page.items.at(-1);
      return fanpageJson({ items: page.items, nextCursor: page.hasMore && last ? Buffer.from(JSON.stringify({ at: last.createdAt, id: last.id })).toString("base64url") : null });
    }),
    reaction: (request: Request, slug: string) => run(async () => {
      celebritySlugSchema.parse(slug);
      const appUserId = await owner(request);
      const input = postReactionInputSchema.parse(await boundedJson(request, 8192));
      const reaction = "reaction" in input ? input.reaction : input.liked ? "like" : "none";
      // kyaa wave round 2: one like is one donation degree, so this notice takes a like and never gives it back (or swaps it for a dislike).
      // Its like event ends with 1/25 (Seoul); later likes would not count toward the donation, so they are refused.
      if (slug === WAVE_ROUND_TWO_NOTICE && (reaction !== "like" || !waveLikeOpen((deps.now ?? Date.now)()))) throw new Error("FAN_WEB_CONFLICT");
      const result = await deps.rpc("set_home_notice_reaction", { p_slug: slug, p_app_user_id: appUserId, p_reaction: reaction });
      const state = checked(homeNoticeParticipationSchema, result);
      // Once per notice, like the fan board: switching or cancelling and liking again never pays twice.
      const reward = state.reaction === "like" && appUserId ? await award(appUserId, slug, { actionKey: "reaction", sourceKey: `home-notice-reaction:${slug}` }) : {};
      return fanpageJson({ ...state, ...reward });
    }),
    removeComment: (request: Request, id: string) => run(async () => {
      z.uuid().parse(id);
      await deps.rpc("remove_home_notice_comment", { p_comment_id: id, p_app_user_id: await owner(request) });
      return fanpageJson({ removed: true });
    }),
  };
}
