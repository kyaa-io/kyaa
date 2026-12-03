import { z } from "zod";
import { publicAuthorStageSchema, publicAuthorTierSchema } from "@/features/rewards/domain/public-author-tier";
import { publicAvatarUrlSchema } from "../../profile/domain/avatar";
import { APP_LOCALES } from "@/i18n/locales";

export const targetTypeSchema = z.enum(["fan_post", "fan_post_comment", "fan_clip", "fan_clip_comment", "notice", "notice_comment", "cheer", "live_submission", "participation_post", "participation_comment"]);
export type TargetType = z.infer<typeof targetTypeSchema>;
export const visibilitySchema = z.enum(["public", "members"]);
const instant = z.iso.datetime({ offset: true });

export const authorSchema = z.object({ nickname: z.string().min(1).max(80), avatarUrl: publicAvatarUrlSchema, tier: publicAuthorTierSchema.optional(), stage: publicAuthorStageSchema });
export const assetSchema = z.object({ id: z.uuid(), width: z.number().int().positive(), height: z.number().int().positive() }).strict();
export type ContentAsset = z.infer<typeof assetSchema>;
export const postSchema = z.object({
  id: z.uuid(), celebritySlug: z.string(), body: z.string().max(5000), visibility: visibilitySchema, revision: z.number().int().positive(),
  author: authorSchema, assets: z.array(assetSchema).max(10),
  video: z.object({ id: z.uuid(), width: z.number().int().positive(), height: z.number().int().positive(), durationSeconds: z.number().positive().max(60) }).strict().nullable().optional(), createdAt: instant, updatedAt: instant, isOwner: z.boolean(),
  likeCount: z.number().int().nonnegative(), liked: z.boolean(), commentCount: z.number().int().nonnegative(), artist: z.boolean().optional(),
  viewCount: z.number().int().nonnegative().optional(),
  // Only on a detail read. dislikeCount is null unless the reader wrote the post or operates its page.
  reaction: z.enum(["like", "dislike"]).nullable().optional(),
  dislikeCount: z.number().int().nonnegative().nullable().optional(),
  // Only on a detail read with format=rich. Older clients never request it, so their strict schema never sees it.
  bodyDoc: z.unknown().optional(),
  // The post has a document that could not be read just now. This is not "no document": saving from the plain body would replace it.
  bodyDocUnavailable: z.boolean().optional(),
}).strict();
export type FanPost = z.infer<typeof postSchema>;
export const postReactionSchema = z.object({ reaction: z.enum(["like", "dislike"]).nullable(), dislikeCount: z.number().int().nonnegative().nullable() }).strict();
export type PostReactionChoice = "like" | "dislike" | "none";
export const postReactionInputSchema = z.union([z.object({ liked: z.boolean() }).strict(), z.object({ reaction: z.enum(["like", "dislike", "none"]) }).strict()]);
export const commentSchema = z.object({
  id: z.uuid(), postId: z.uuid(), parentId: z.uuid().nullable(), body: z.string().min(1).max(1000), revision: z.number().int().positive(),
  author: authorSchema, createdAt: instant, isOwner: z.boolean(), artist: z.boolean().optional(),
  reactions: z.array(z.object({ emoji: z.enum(["❤", "👏", "✨"]), count: z.number().int().nonnegative(), selected: z.boolean() }).strict()).max(3).default([]),
  /** Top-level comments only, and only with ?fields=replies. */
  replyCount: z.number().int().nonnegative().optional(),
}).strict();
export type PostComment = z.infer<typeof commentSchema>;
export const postPageSchema = z.object({ items: z.array(postSchema).max(50), nextCursor: z.string().nullable() }).strict();
/** The next newer and the next older post of the same fan board that this viewer can read; null where there is none. */
export const postNeighborsSchema = z.object({ newer: postSchema.nullable(), older: postSchema.nullable() }).strict();
/** How many rows of the post's fan board (fan posts and cheers, newest first) come before it for this viewer. */
export const postBoardPositionSchema = z.object({ before: z.number().int().nonnegative() }).strict();
/** For a signed-in reader: the comments on this page whose heart and whose reply would still pay now (read_social_earn_comment_offers).
 * The +1 badges are drawn from this alone; a page without it draws none for a signed-in reader. */
export const commentEarnOffersSchema = z.object({ like: z.array(z.uuid()).max(50), reply: z.array(z.uuid()).max(50) }).strict();
export type CommentEarnOffers = z.infer<typeof commentEarnOffersSchema>;
export const commentPageSchema = z.object({ items: z.array(commentSchema).max(50), nextCursor: z.string().nullable(), earn: commentEarnOffersSchema.optional() }).strict();
export const savePostSchema = z.object({ body: z.string().trim().max(5000), visibility: visibilitySchema, assetIds: z.array(z.uuid()).max(4) }).strict()
  .refine(value => value.body.length > 0 || value.assetIds.length > 0, "Content required")
  .refine(value => new Set(value.assetIds).size === value.assetIds.length, "Duplicate asset");
export const createPostSchema = savePostSchema.safeExtend({ idempotencyKey: z.uuid() });
// Wider wire capacity is scoped by the durable target in save_fan_post; program clients retain the legacy schema.
const boardSavePostSchema=z.object({body:z.string().trim().max(5000),visibility:visibilitySchema,assetIds:z.array(z.uuid()).max(10),bodyDoc:z.unknown().optional()}).strict().refine(value=>value.body.length>0||value.assetIds.length>0,'Content required').refine(value=>new Set(value.assetIds).size===value.assetIds.length,'Duplicate asset');
export const boardCreatePostSchema=boardSavePostSchema.safeExtend({idempotencyKey:z.uuid()});
export const boardEditPostSchema=boardSavePostSchema.safeExtend({expectedRevision:z.number().int().positive()});
export const postAttachmentPolicySchema=z.object({photoLimit:z.union([z.literal(4),z.literal(10)]),videoAllowed:z.boolean()}).strict().refine(value=>value.videoAllowed===(value.photoLimit===10));

export const editPostSchema = savePostSchema.safeExtend({ expectedRevision: z.number().int().positive() });
export const createCommentSchema = z.object({ body: z.string().trim().min(1).max(1000), parentId: z.uuid().nullable().default(null), idempotencyKey: z.uuid() }).strict();
export const targetSchema = z.object({ targetType: targetTypeSchema, targetId: z.uuid() }).strict();
export const reportInputSchema = targetSchema.extend({ reason: z.string().trim().min(1).max(500), idempotencyKey: z.uuid() });
/** `slots: "title-body"` asks for a board post's title and article as two separate cached translations (fan_post only); without it the whole text is translated as before. */
export const translationInputSchema = targetSchema.extend({ targetLocale: z.enum(APP_LOCALES), locale: z.enum(["ko", "en"]).default("ko"), slots: z.literal("title-body").optional() });
export const translationSchema = z.object({
  targetType: targetTypeSchema, targetId: z.uuid(), targetLocale: z.enum(APP_LOCALES), translatedText: z.string().min(1).max(100_000), sourceRevision: z.number().int().positive(), cached: z.boolean(),
}).strict();
export const slotTranslationSchema = z.object({
  targetType: targetTypeSchema, targetId: z.uuid(), targetLocale: z.enum(APP_LOCALES), sourceRevision: z.number().int().positive(), cached: z.boolean(),
  slots: z.object({ title: z.string().min(1).max(100_000).optional(), article: z.string().min(1).max(100_000).optional() }).strict()
    .refine(slots => slots.title !== undefined || slots.article !== undefined),
}).strict();
export type SlotTranslation = z.infer<typeof slotTranslationSchema>;
export const blockSchema = z.object({ id: z.uuid(), nickname: z.string(), avatarUrl: publicAvatarUrlSchema, createdAt: instant }).strict();
export const blocksSchema = z.object({ items: z.array(blockSchema) }).strict();
export const reportSchema = z.object({
  id: z.uuid(), targetType: targetTypeSchema, targetId: z.uuid(), targetRevision: z.number().int().positive(),
  reason: z.string(), status: z.enum(["open", "resolved", "dismissed"]), createdAt: instant,
  target: z.object({ body: z.string().nullable(), celebritySlug: z.string() }).strict().nullable(),
}).strict();
export const adminReportSchema = reportSchema.extend({
  // "user_profile" and the "group_post" context come from B6 profile reports; this build ships before that migration.
  targetType: z.enum([...targetTypeSchema.options, "dm_message", "user_block", "user_profile"]),
  target: z.object({
    body: z.string().nullable(), celebritySlug: z.string().nullable(),
    authorUserId: z.uuid().nullable().optional(), authorNickname: z.string().nullable().optional(),
    contextTargetType: z.enum([...targetTypeSchema.options, "group_post"]).nullable().optional(), contextTargetId: z.uuid().nullable().optional(),
  }).strict().nullable(),
});
export const adminReportPageSchema = z.object({ items: z.array(adminReportSchema).max(50), nextCursor: z.string().nullable() }).strict();
export const adminReportSummarySchema = z.object({ openCount: z.number().int().nonnegative(), overdueCount: z.number().int().nonnegative(), oldestDueAt: instant.nullable() }).strict();
export const reportPageSchema = z.object({ items: z.array(reportSchema).max(50), nextCursor: z.string().nullable() }).strict();
export const noticeSchema = z.object({
  id: z.uuid(), slug: z.string(), title: z.string(), pinned: z.boolean(), kind: z.enum(["standard", "welcome"]),
  postType: z.enum(["notice", "artist_post"]), visibility: visibilitySchema, revision: z.number().int().positive(), publishedAt: instant, body: z.unknown(),
  likeCount: z.number().int().nonnegative().optional(), liked: z.boolean().optional(),
}).strict();
