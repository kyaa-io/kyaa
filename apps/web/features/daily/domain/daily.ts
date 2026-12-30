import { z } from "zod";
import { ITEM_CATEGORIES, MAX_ITEMS_PER_POST, publicItemSchema } from "@/features/post-items/domain/post-items";

const instant = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
const author = { celebritySlug: z.string(), celebrityName: z.string(), celebrityImage: z.string() };
const size = z.object({ width: z.number().positive(), height: z.number().positive() }).strict();
const creator = z.object({ slug: z.string(), name: z.string(), image: z.string() }).strict();
export type DailyCreator = z.infer<typeof creator>;
const shared = { id: z.uuid(), slug: z.string(), publishedAt: instant, likeCount: count, viewerLiked: z.boolean(), commentCount: count, items: z.array(publicItemSchema).max(MAX_ITEMS_PER_POST) };

export const dailyCategorySchema = z.enum(ITEM_CATEGORIES);

/** What `list_daily_posts` returns: the post's own title and body, which the server turns into a picture and a first line. */
export const dailyRowsSchema = z.object({
  items: z.array(z.object({ ...shared, ...author, title: z.string(), body: z.unknown(), coverSize: size.nullable() }).strict()).max(20),
  creators: z.array(creator),
  hasMore: z.boolean(),
}).strict();

/** One card of the feed. `picture` is the post's first photo, or the mirrored cover of its video. */
export const dailyPostSchema = z.object({
  ...shared, ...author, text: z.string(),
  picture: z.object({ kind: z.enum(["photo", "cover"]), src: z.string(), width: z.number().positive().nullable(), height: z.number().positive().nullable() }).strict(),
}).strict();
export type DailyPost = z.infer<typeof dailyPostSchema>;

export const dailyPageSchema = z.object({ posts: z.array(dailyPostSchema).max(20), creators: z.array(creator), nextCursor: z.string().nullable() }).strict();
export type DailyPage = z.infer<typeof dailyPageSchema>;
