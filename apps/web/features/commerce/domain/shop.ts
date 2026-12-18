import { z } from "zod";

/** A fan page's official store, mirrored on its '상품' tab (FLENO-SHOP-MIRROR-1218). Name and price are the store's own words. */
const httpsUrl = z.url().refine(value => value.startsWith("https://"));
const instant = z.iso.datetime({ offset: true });

export const shopProductSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().min(1),
  price: z.string().nullable(),
  imageUrl: httpsUrl.nullable(),
  url: httpsUrl,
  soldOut: z.boolean(),
  /** First listed by the store within the last 14 days (never a product the first read already found). */
  isNew: z.boolean(),
}).strict();
export type ShopProduct = z.infer<typeof shopProductSchema>;

export const brandShopSchema = z.object({
  storeUrl: httpsUrl.nullable(),
  syncedAt: instant.nullable(),
  products: z.array(shopProductSchema).max(200),
}).strict();
export type BrandShop = z.infer<typeof brandShopSchema>;

/** A page without a store reads as an empty shop. */
export const noShop: BrandShop = { storeUrl: null, syncedAt: null, products: [] };

export const shopPlatforms = ["cafe24"] as const;
export const shopSourceSchema = z.object({
  id: z.uuid(),
  platform: z.enum(shopPlatforms),
  storeUrl: httpsUrl,
  listPath: z.string().regex(/^\/[A-Za-z0-9/_.-]{0,199}$/),
}).strict();
export type ShopSource = z.infer<typeof shopSourceSchema>;

/** One product as a collector reads it from the store's public list. */
export const shopItemSchema = z.object({
  externalId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().trim().min(1).max(300),
  price: z.string().trim().min(1).max(60).nullable(),
  imageUrl: httpsUrl.max(2048).nullable(),
  url: httpsUrl.max(2048),
  soldOut: z.boolean(),
}).strict();
export type ShopItem = z.infer<typeof shopItemSchema>;

export const shopIngestResultSchema = z.object({
  succeeded: z.boolean(), received: z.number().optional(), created: z.number().optional(), updated: z.number().optional(),
  unchanged: z.number().optional(), withdrawn: z.number().optional(),
}).strict();
