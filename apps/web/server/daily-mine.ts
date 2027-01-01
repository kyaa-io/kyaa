import "server-only";
import type { JSONContent } from "@tiptap/core";
import { z } from "zod";
import { dailyCategorySchema } from "@/features/daily/domain/daily";
import { myItemResultSchema, myItemSchema, myPostRowsSchema, myPostsSchema, suggestionsSchema } from "@/features/daily/domain/my-posts";
import { creatorFieldErrors, creatorItemSchema } from "@/features/post-items/domain/post-items";
import { boundedJson, correlation, json } from "@/server/certification/certification-http";
import { firstLine } from "@/server/daily-feed";
import { contentFailure, type ContentDependencies } from "@/server/fan-posts/routes";
import { parseNoticeDocument } from "@/server/notice/notice-domain";

type Deps = Pick<ContentDependencies, "rpc" | "authorize">;

const addBody = z.object({ noticeId: z.uuid(), itemId: z.uuid(), item: z.unknown() }).strict();
const changeBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), updatedAt: z.iso.datetime({ offset: true }), item: z.unknown() }).strict(),
  z.object({ action: z.enum(["confirm", "hide", "undo"]), updatedAt: z.iso.datetime({ offset: true }) }).strict(),
]);

/** What the database refuses, as a status the screen can act on. */
const refusals: Record<string, { status: number; code: string }> = {
  DAILY_MINE_FORBIDDEN: { status: 403, code: "FAN_WEB_FORBIDDEN" },
  DAILY_MINE_NOT_FOUND: { status: 404, code: "FAN_WEB_NOT_FOUND" },
  DAILY_MINE_STALE: { status: 409, code: "FAN_WEB_CONFLICT" },
  DAILY_MINE_FULL: { status: 400, code: "DAILY_MINE_FULL" },
  DAILY_MINE_NOTE_UNREAD: { status: 400, code: "FAN_WEB_INVALID_INPUT" },
  DAILY_MINE_INVALID: { status: 400, code: "FAN_WEB_INVALID_INPUT" },
};
function failure(error: unknown) {
  if (error instanceof Error) {
    const refusal = refusals[error.message];
    if (refusal) return json({ error: { code: refusal.code } }, refusal.status);
    // A value the table itself refuses (length, https address).
    if ((error as Error & { code?: string }).code === "23514") return json({ error: { code: "FAN_WEB_INVALID_INPUT" } }, 400);
  }
  return contentFailure(error);
}

/** The item the form sent, or a 400 naming the fields that are wrong. */
function checkedItem(value: unknown) {
  const result = creatorItemSchema.safeParse(value);
  if (result.success) return { item: result.data, refused: null };
  return { item: null, refused: json({ error: { code: "FAN_WEB_INVALID_INPUT", fields: creatorFieldErrors(value) } }, 400) };
}

/** The signed-in creator's own posts on 일상. The account and the creator come from the session, never from the request. */
export function createDailyMineHandlers(deps: Deps) {
  const owner = async (request: Request) => (await deps.authorize(request.headers.get("authorization"))).appUserId;
  const run = async (action: () => Promise<Response>) => { try { return await action(); } catch (error) { return failure(error); } };
  const write = async (request: Request, args: { action: string; noticeId?: string; itemId?: string; updatedAt?: string; item?: unknown }, appUserId: string) =>
    json(myItemResultSchema.parse({ item: await deps.rpc("write_my_daily_item", { p_app_user_id: appUserId, p_action: args.action,
      p_notice_id: args.noticeId ?? null, p_item_id: args.itemId ?? null, p_updated_at: args.updatedAt ?? null, p_item: args.item ?? null,
      p_correlation_id: correlation(request) }) }));
  return {
    posts: (request: Request) => run(async () => {
      const p_app_user_id = await owner(request);
      const p_locale = z.enum(["ko", "en"]).parse(new URL(request.url).searchParams.get("locale") ?? "ko");
      const data = myPostRowsSchema.parse(await deps.rpc("read_my_daily_posts", { p_app_user_id, p_locale }));
      if (data.creator === null) return json(data);
      return json(myPostsSchema.parse({ ...data, posts: data.posts.map(({ title, body, ...post }) =>
        ({ ...post, text: firstLine(parseNoticeDocument(body) as JSONContent) || title })) }));
    }),
    add: (request: Request) => run(async () => {
      const appUserId = await owner(request);
      const body = addBody.parse(await boundedJson(request));
      const { item, refused } = checkedItem(body.item);
      return refused ?? write(request, { action: "add", noticeId: body.noticeId, itemId: body.itemId, item }, appUserId);
    }),
    item: (request: Request, itemId: string) => run(async () => {
      z.uuid().parse(itemId);
      const p_app_user_id = await owner(request);
      const raw = await deps.rpc("read_my_daily_item", { p_app_user_id, p_item_id: itemId });
      if (raw === null) throw new Error("FAN_WEB_NOT_FOUND");
      return json({ item: myItemSchema.parse(raw) });
    }),
    change: (request: Request, itemId: string) => run(async () => {
      z.uuid().parse(itemId);
      const appUserId = await owner(request);
      const body = changeBody.parse(await boundedJson(request));
      if (body.action !== "edit") return write(request, { action: body.action, itemId, updatedAt: body.updatedAt }, appUserId);
      const { item, refused } = checkedItem(body.item);
      return refused ?? write(request, { action: "edit", itemId, updatedAt: body.updatedAt, item }, appUserId);
    }),
    suggest: (request: Request) => run(async () => {
      const p_app_user_id = await owner(request), params = new URL(request.url).searchParams;
      const p_category = dailyCategorySchema.parse(params.get("category"));
      const p_q = z.string().trim().min(2).max(120).parse(params.get("q"));
      return json(suggestionsSchema.parse(await deps.rpc("search_my_daily_items", { p_app_user_id, p_category, p_q })));
    }),
  };
}
