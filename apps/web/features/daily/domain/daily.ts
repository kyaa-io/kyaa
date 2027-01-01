import { z } from "zod";
import { dailyCategoryOrder, ITEM_CATEGORIES, MAX_ITEMS_PER_POST, publicItemSchema, type ItemCategory, type PublicItem } from "@/features/post-items/domain/post-items";

const instant = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
const author = { celebritySlug: z.string(), celebrityName: z.string(), celebrityImage: z.string() };
const creator = z.object({ slug: z.string(), name: z.string(), image: z.string() }).strict();
export type DailyCreator = z.infer<typeof creator>;
const shared = { id: z.uuid(), slug: z.string(), publishedAt: instant, likeCount: count, viewerLiked: z.boolean(), commentCount: count, items: z.array(publicItemSchema).max(MAX_ITEMS_PER_POST) };

export const dailyCategorySchema = z.enum(ITEM_CATEGORIES);

/** The post's first photo, or the mirrored cover of its video. */
const picture = z.object({ kind: z.enum(["photo", "cover"]), src: z.string(), width: z.number().positive().nullable(), height: z.number().positive().nullable() }).strict();

/** What `list_daily_posts` returns with `p_cards`: every row is a card, with the picture the database chose. The server only takes the first line from the body. */
export const dailyRowsSchema = z.object({
  items: z.array(z.object({ ...shared, ...author, title: z.string(), body: z.unknown(), picture }).strict()).max(20),
  creators: z.array(creator),
  hasMore: z.boolean(),
  /** Every card under the same creator and kind, whatever the page. There only with `p_total`. */
  total: count.optional(),
}).strict();

/** One card of the feed. */
export const dailyPostSchema = z.object({
  ...shared, ...author, text: z.string(), picture }).strict();
export type DailyPost = z.infer<typeof dailyPostSchema>;

/** `total` is present only when the request asked for it: a screen built before it refuses an unknown key. */
export const dailyPageSchema = z.object({ posts: z.array(dailyPostSchema).max(20), creators: z.array(creator), nextCursor: z.string().nullable(), total: count.optional() }).strict();
export type DailyPage = z.infer<typeof dailyPageSchema>;

/** Roughly what fits beside the 광고 tag on a 390 card: 9 Hangul letters or 18 Latin ones. */
const AD_LABEL_ROOM = 18;
const labelWidth = (label: string) => [...label].reduce((width, letter) => width + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(letter) ? 2 : 1), 0);

/**
 * The one item a card names: the first of the kind being filtered by, else of the first kind its count tag names.
 * The brand is written once; a place is its name without an @account; a long ad label gives up the brand so the product stays readable.
 */
export function dailyLead(items: readonly PublicItem[], category: ItemCategory | null): { name: string; isAd: boolean; more: number } | null {
  const kind = category ?? dailyCategoryOrder.find(entry => items.some(item => item.category === entry));
  const item = items.find(entry => entry.category === kind);
  if (!item) return null;
  const brand = item.category === "place" ? null : item.brand?.trim();
  let name = item.category === "place" ? item.name.replace(/\s*\(?@[\w.]+\)?/g, "").trim() || item.name : item.name;
  if (brand) {
    const repeated = name.toLowerCase().startsWith(brand.toLowerCase());
    const label = repeated ? name : `${brand} ${name}`;
    if (!item.isAd || labelWidth(label) <= AD_LABEL_ROOM) name = label;
    else if (repeated) name = name.slice(brand.length).trim() || name;
  }
  return { name, isAd: item.isAd, more: items.length - 1 };
}
