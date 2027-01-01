import { z } from "zod";
import { MAX_ITEMS_PER_POST, publicItemSchema, type ItemCategory } from "@/features/post-items/domain/post-items";

const instant = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

/** One item as its creator sees it: the reader's fields, whether it shows, and the time a write must name. */
export const myItemSchema = publicItemSchema.extend({ isPublic: z.boolean(), updatedAt: instant }).strict();
export type MyItem = z.infer<typeof myItemSchema>;

export const myPostStates = ["pending", "empty", "done"] as const;
export type MyPostState = (typeof myPostStates)[number];

const creator = z.object({ slug: z.string(), name: z.string(), image: z.string() }).strict();
const picture = z.object({ kind: z.enum(["photo", "cover"]), src: z.string(), width: z.number().positive().nullable(), height: z.number().positive().nullable() }).strict();
const post = {
  id: z.uuid(), slug: z.string(), celebritySlug: z.string(), publishedAt: instant, state: z.enum(myPostStates),
  picture: picture.nullable(), items: z.array(myItemSchema).max(MAX_ITEMS_PER_POST),
};
const counts = z.object({ pending: count, empty: count, done: count }).strict();

/** `read_my_daily_posts`: `creator` alone and null for any account that is not a creator's own. */
export const myPostRowsSchema = z.union([
  z.object({ creator: z.null() }).strict(),
  z.object({ creator, counts, posts: z.array(z.object({ ...post, title: z.string(), body: z.unknown() }).strict()).max(300) }).strict(),
]);
export const myPostsSchema = z.union([
  z.object({ creator: z.null() }).strict(),
  z.object({ creator, counts, posts: z.array(z.object({ ...post, text: z.string() }).strict()).max(300) }).strict(),
]);
export type MyPosts = z.infer<typeof myPostsSchema>;
export type MyCreatorPosts = Extract<MyPosts, { counts: unknown }>;
export type MyPost = MyCreatorPosts["posts"][number];

/** What the name search returns: the values the form fills in, nothing about whose post they came from. */
export const suggestionSchema = z.object({
  name: z.string(), brand: z.string().nullable(), region: z.string().nullable(), address: z.string().nullable(), hours: z.string().nullable(),
  linkUrl: z.string().nullable(), imageUrl: z.string().nullable(),
}).strict();
export type Suggestion = z.infer<typeof suggestionSchema>;
export const suggestionsSchema = z.object({ items: z.array(suggestionSchema).max(5) }).strict();

export const myItemResultSchema = z.object({ item: myItemSchema }).strict();

/** The fields of the add and edit form. */
export type MyItemValues = { category: ItemCategory; brand: string; name: string; linkUrl: string; comment: string; region: string; address: string; hours: string; isAd: boolean };
export const valuesOf = (item: MyItem): MyItemValues => ({ category: item.category, brand: item.brand ?? "", name: item.name, linkUrl: item.linkUrl ?? "", comment: item.comment ?? "",
  region: item.region ?? "", address: item.address ?? "", hours: item.hours ?? "", isAd: item.isAd });
/** The fields only a place, or only a product, has. */
const kindFields = (category: ItemCategory) => category === "place" ? ["region", "address", "hours"] as const : ["brand", "linkUrl"] as const;

/** After a save conflict: `known` is every value set this form has read or sent, `own` the fields already found to be the creator's
 * edits, `values` what is typed now, `latest` what is stored now. A field that differs from any known set is the creator's edit: a
 * save whose answer was lost may or may not have been written, so what was typed between two sends counts too. Those edits stay and
 * every other field takes the newest value. A place turned into a product elsewhere (or the reverse) would hide an edited field and
 * drop it from the next save, so then the creator's kind stays too, with the newest one offered under it. */
export function mergeLatest(known: readonly MyItemValues[], own: ReadonlySet<keyof MyItemValues>, values: MyItemValues, latest: MyItemValues) {
  const edited = (key: keyof MyItemValues) => own.has(key) || known.some(set => set[key] !== values[key]);
  const fields = kindFields(values.category);
  const keepKind = (values.category === "place") !== (latest.category === "place") && fields.some(edited);
  const kept = (key: keyof MyItemValues) => edited(key) || (keepKind && (key === "category" || (fields as readonly string[]).includes(key)));
  const keys = Object.keys(latest) as (keyof MyItemValues)[];
  return {
    values: Object.fromEntries(keys.map(key => [key, kept(key) ? values[key] : latest[key]])) as MyItemValues,
    own: new Set(keys.filter(edited)),
  };
}
