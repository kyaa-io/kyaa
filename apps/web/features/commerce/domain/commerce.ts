import { z } from "zod";

/** A creator's brands, their rewarded link clicks and imported live-commerce broadcasts (LEEYOONMI-FANPAGE-1201). */
const slug = z.string().max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const httpsUrl = z.url().refine(value => value.startsWith("https://"));
const imageSrc = z.string().regex(/^(\/images\/[A-Za-z0-9_./-]+|https:\/\/\S+)$/);
const instant = z.iso.datetime({ offset: true });

export const brandLinkSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]{1,40}$/),
  kind: z.enum(["official", "store", "instagram", "youtube", "live", "other"]),
  label: z.string().min(1).max(60),
  url: httpsUrl,
});
export type BrandLink = z.infer<typeof brandLinkSchema>;

export const creatorBrandSchema = z.object({
  slug,
  relationship: z.enum(["founder", "operator", "host"]),
  name: z.string().min(1),
  category: z.string(),
  summary: z.string(),
  logoUrl: imageSrc.nullable(),
  images: z.array(z.object({ src: imageSrc, alt: z.string() })).max(8),
  links: z.array(brandLinkSchema).min(1).max(8),
  /** Today's reward for this brand is already paid to the signed-in member. */
  received: z.boolean(),
});
export type CreatorBrand = z.infer<typeof creatorBrandSchema>;

export const commercePlatforms = ["clickmate", "naver", "kakao"] as const;
export const commerceBroadcastSchema = z.object({
  id: z.uuid(),
  platform: z.enum(commercePlatforms),
  title: z.string().min(1),
  startsAt: instant,
  endsAt: instant,
  url: httpsUrl,
  thumbnailUrl: httpsUrl.nullable(),
  brandSlug: slug.nullable(),
  brandName: z.string().nullable(),
  brandLogoUrl: imageSrc.nullable(),
});
export type CommerceBroadcast = z.infer<typeof commerceBroadcastSchema>;

export const creatorCommerceSchema = z.object({
  youtubeLive: z.boolean(),
  reward: z.object({ points: z.number().int().positive(), dailyLimit: z.number().int().positive(), remaining: z.number().int().nonnegative().nullable() }),
  brands: z.array(creatorBrandSchema),
  upcoming: z.array(commerceBroadcastSchema),
  past: z.array(commerceBroadcastSchema),
});
export type CreatorCommerce = z.infer<typeof creatorCommerceSchema>;

export const brandClickRequestSchema = z.object({ linkKey: brandLinkSchema.shape.key }).strict();
export const brandClickResultSchema = z.object({
  recorded: z.boolean(), points: z.number().int().nonnegative(), capped: z.boolean(), reason: z.string().nullable(), replayed: z.boolean(),
}).strict();
export type BrandClickResult = z.infer<typeof brandClickResultSchema>;

export const youtubeSettingsSchema = z.object({ youtubeLive: z.boolean(), youtubeGalleryLimit: z.number().int().min(6).max(50) });

/** What the channel airs now, latest start first. The first one is shown; the viewer can pick another. */
export const youtubeLiveResponseSchema = z.object({
  lives: z.array(z.object({ videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/), title: z.string(), startedAt: instant })).max(4),
});
export type YouTubeLiveResponse = z.infer<typeof youtubeLiveResponseSchema>;

/** One broadcast as a collector reads it. The title is the source's own words. */
export const liveCommerceItemSchema = z.object({
  externalId: z.string().min(1).max(200),
  title: z.string().trim().min(1).max(500),
  startsAt: instant,
  endsAt: instant.nullable().optional(),
  url: httpsUrl.max(2048),
  thumbnailUrl: httpsUrl.max(2048).nullable().optional(),
  brandSlug: slug.nullable().optional(),
}).strict();

/** Each platform's broadcasts must link to that platform. */
export const commerceHosts: Record<(typeof commercePlatforms)[number], RegExp> = {
  clickmate: /(^|\.)clickmate\.(co\.kr|kr|com|io|tv|live|shop)$/,
  naver: /(^|\.)(naver\.com|naver\.me)$/,
  kakao: /(^|\.)(kakao\.com|kakao\.co\.kr)$/,
};

export const liveCommerceIngestSchema = z.object({
  celebritySlug: slug,
  platform: z.enum(commercePlatforms),
  /** The whole upcoming list was read. Only then may a vanished upcoming broadcast be cancelled. */
  complete: z.boolean(),
  collectorError: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/).nullable().optional(),
  items: z.array(liveCommerceItemSchema).max(100),
}).strict()
  .refine(value => !value.collectorError || value.items.length === 0, "A failed collection carries no broadcasts")
  .refine(value => value.items.every(item => commerceHosts[value.platform].test(new URL(item.url).hostname)), "A broadcast must link to its own platform");
