import { z } from "zod";

/** What a creator wore, ate, used and visited in an official post. Stored apart from the collected caption and photos. */
export const ITEM_CATEGORIES = ["fashion", "food", "beauty", "place"] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export const MAX_ITEMS_PER_POST = 30;

const instant = z.iso.datetime({ offset: true });
const httpsUrl = z.string().max(500).regex(/^https:\/\/[^\s]+$/);
const sourceKind = z.enum(["ai", "creator"]).optional();
const category = z.enum(ITEM_CATEGORIES);

/** One item a fan may read: public and reviewed. */
export const publicItemSchema = z.object({
  id: z.uuid(), category, brand: z.string().nullable(), name: z.string(), priceBand: z.string().nullable(), linkUrl: httpsUrl.nullable(),
  comment: z.string().nullable(), region: z.string().nullable(), address: z.string().nullable(), hours: z.string().nullable(),
  accessNote: z.string().nullable(), lat: z.number().nullable(), lng: z.number().nullable(), isAd: z.boolean(), sortOrder: z.number().int(),
  /** Present only when the item has a photo. */
  imageUrl: httpsUrl.optional(),
  /** Present only for an item the creator entered or checked. */
  verifiedByCreator: z.boolean().optional(),
}).strict();
export type PublicItem = z.infer<typeof publicItemSchema>;

export const publicItemsSchema = z.object({
  items: z.array(publicItemSchema).max(MAX_ITEMS_PER_POST),
  editedAt: instant.nullable(),
  editedByKind: z.enum(["kyaa", "creator"]).nullable(),
  sourceUrl: z.string().nullable(),
  sourcePlatform: z.enum(["instagram", "tiktok"]).nullable(),
}).strict();
export type PublicItems = z.infer<typeof publicItemsSchema>;

export const adminItemSchema = publicItemSchema.extend({
  sourceKind, isPublic: z.boolean(), creatorConfirmed: z.boolean(), creatorConfirmedNote: z.string().nullable(), updatedAt: instant, imageSourceUrl: httpsUrl.optional(),
}).strict();
export type AdminItem = z.infer<typeof adminItemSchema>;
export const adminItemsSchema = z.object({ items: z.array(adminItemSchema).max(MAX_ITEMS_PER_POST) }).strict();

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform(value => value || null);
const optionalHttps = z.string().trim().max(500).nullish().transform(value => value || null).pipe(httpsUrl.nullable());
/** A photo address keeps "not sent" apart from "cleared": an editor opened before photos existed sends neither key, and the save then keeps the stored photo. */
const photoAddress = z.string().trim().max(500).nullish().transform(value => value === undefined ? undefined : value || null).pipe(httpsUrl.nullable().optional());
/** What the admin screen sends. A row without an id is new; a row left out of the list is removed. */
export const adminItemInputSchema = z.object({
  id: z.uuid().optional(), category,
  brand: optionalText(80), name: z.string().trim().min(1).max(120), priceBand: optionalText(40),
  linkUrl: optionalHttps, imageUrl: photoAddress, imageSourceUrl: photoAddress,
  comment: optionalText(300), region: optionalText(40), address: optionalText(160), hours: optionalText(120), accessNote: optionalText(160),
  lat: z.number().min(-90).max(90).nullish().transform(value => value ?? null), lng: z.number().min(-180).max(180).nullish().transform(value => value ?? null),
  sourceKind, isPublic: z.boolean(), isAd: z.boolean(), creatorConfirmed: z.boolean(), creatorConfirmedNote: optionalText(200),
}).strict().superRefine((item, context) => {
  const issue = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
  if (item.sourceKind === "creator" && !item.creatorConfirmedNote) issue("creatorConfirmedNote", "Creator verification needs evidence");
  if (item.imageUrl && !item.imageSourceUrl) issue("imageSourceUrl", "A photo needs the address it came from");
  if (item.isPublic && !item.creatorConfirmed) issue("isPublic", "A public item needs publication review");
  if ((item.lat === null) !== (item.lng === null)) issue("lat", "Latitude and longitude come together");
  if (item.category !== "place" && (item.region || item.address || item.hours || item.accessNote || item.lat !== null)) issue("category", "Place fields belong to a place");
});
export type AdminItemInput = z.infer<typeof adminItemInputSchema>;
export const adminItemsInputSchema = z.object({
  items: z.array(adminItemInputSchema).max(MAX_ITEMS_PER_POST),
  /** The rows as the editor read them. A save over a list that changed since is refused. */
  loaded: z.array(z.object({ id: z.uuid(), updatedAt: instant }).strict()).max(MAX_ITEMS_PER_POST).optional(),
}).strict();

export type AdminProblemField = "name" | "linkUrl" | "imageUrl" | "imageSourceUrl" | "coordinates" | "creatorConfirmedNote" | "isPublic" | "other";
/** The first row the server would refuse, found with the same schema before anything is sent. */
export function firstProblem(inputs: readonly unknown[]): { row: number; field: AdminProblemField } | null {
  for (const [index, input] of inputs.entries()) {
    const result = adminItemInputSchema.safeParse(input);
    if (result.success) continue;
    const path = result.error.issues[0]?.path[0];
    const field = path === "name" || path === "linkUrl" || path === "imageUrl" || path === "imageSourceUrl" || path === "creatorConfirmedNote" || path === "isPublic" ? path : path === "lat" || path === "lng" ? "coordinates" : "other";
    return { row: index + 1, field };
  }
  return null;
}

/** A field the creator's form may leave out: "not sent" keeps the stored value, "" clears it. */
const keptText = (max: number) => z.string().trim().max(max).nullish().transform(value => value === undefined ? undefined : value || null);
/** What the creator's form sends for one item. The evidence note is the server's and is refused here like any unknown key. */
export const creatorItemSchema = z.object({
  category, name: z.string().trim().min(1).max(120), brand: keptText(80), comment: keptText(300),
  linkUrl: photoAddress, region: keptText(40), address: keptText(160), hours: keptText(120), isAd: z.boolean().optional(),
  /** Only with a value picked from the name search; the database takes it only for that same product. */
  imageUrl: photoAddress,
}).strict().superRefine((item, context) => {
  if (item.category !== "place" && (item.region || item.address || item.hours)) context.addIssue({ code: "custom", path: ["category"], message: "Place fields belong to a place" });
});
export type CreatorItemInput = z.input<typeof creatorItemSchema>;
export const creatorFields = ["name", "brand", "linkUrl", "comment", "region", "address", "hours"] as const;
export type CreatorField = (typeof creatorFields)[number];
export function creatorFieldErrors(input: unknown): CreatorField[] {
  const result = creatorItemSchema.safeParse(input);
  return result.success ? [] : creatorFields.filter(field => result.error.issues.some(issue => issue.path[0] === field));
}

/** Cider's image server sends a 9 MB original unless a width is asked for (3× the widest item photo box, 96). */
export function itemPhotoSrc(url: string | undefined): string | undefined {
  return url && /^https:\/\/img1\.shopcider\.com\/[^?#]+$/.test(url) ? `${url}?x-oss-process=image/resize,w_288` : url;
}

/** Instagram's own address for a post, used for the "view original" button. */
export function itemSourceHref(info: Pick<PublicItems, "sourceUrl">): string | null {
  if (!info.sourceUrl) return null;
  try { const url = new URL(info.sourceUrl); return url.protocol === "https:" ? url.toString() : null; } catch { return null; }
}

export const itemCategoryOrder: readonly ItemCategory[] = ["fashion", "food", "beauty", "place"];

/** The order of the kinds on the 일상 tab: its filter chips and the counts over each photo. */
export const dailyCategoryOrder: readonly ItemCategory[] = ["place", "fashion", "beauty", "food"];

/** The order of "일상 속 발견" on the post opened from 일상, and of the items the sheet steps through there. */
export const discoveryOrder: readonly ItemCategory[] = ["place", "food", "beauty", "fashion"];
export const byDiscoveryOrder = (items: readonly PublicItem[]) => discoveryOrder.flatMap(category => items.filter(item => item.category === category));
