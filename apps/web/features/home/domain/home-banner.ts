import type { AppLocale } from "@/i18n/locales";
import { z } from "zod";
import { safeAssetUrlSchema } from "../../live/domain/live-event";

export const bannerLocaleSchema = z.enum(["ko", "en"]);
export const bannerSlotSchema = z.enum(["chemi_promo_popup", "member_event_popup", "home_below_board", "home_between_events", "home_mid", "fanpage_below_gallery", "fanpage_second", "dukjil_mid", "dukjil_side", "dukjil_side_2", "dukjil_side_3"]);
export type BannerSlot = z.infer<typeof bannerSlotSchema>;
export type BannerSlotArea = "home" | "fanpage" | "dukjil" | "member-event" | "chemi-promo";
export const bannerSlotsByArea: Record<BannerSlotArea, readonly BannerSlot[]> = { "chemi-promo": ["chemi_promo_popup"], "member-event": ["member_event_popup"], home: ["home_below_board", "home_between_events", "home_mid"], fanpage: ["fanpage_below_gallery", "fanpage_second"], dukjil: ["dukjil_mid", "dukjil_side", "dukjil_side_2", "dukjil_side_3"] };
export const bannerPlacementSchema = z.enum(["home", "groups", "both", ...bannerSlotSchema.options]);
export const bannerCategorySchema = z.enum(["event", "group", "fanpage", "announcement", "live", "guide", "ad"]);
export function isMemberEventHref(value: string) {
  return /^\/live\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ||
    /^\/pages\/groups\/[0-9a-f-]{36}\/raffles\/[0-9a-f-]{36}$/.test(value);
}

export function isChemiPromoHref(value: string) {
  return value === "/chemi" || value === "/guide/chemi";
}

export function isScheduledPopup(placement?: string) {
  return placement === "member_event_popup" || placement === "chemi_promo_popup";
}

const popupSchedule = {
  startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
};
const bannerMetadata = { placement: bannerPlacementSchema.optional(), category: bannerCategorySchema.optional() };

// Guide banners are shown on the home slider and the discovery slider; the event card list leaves them out.
export const isGuideBanner = (banner: { category?: string }): boolean => banner.category === "guide";
export const withoutGuideBanners = <T extends { category?: string }>(banners: readonly T[]): T[] => banners.filter(banner => !isGuideBanner(banner));
// Discovery slides: the managed discovery banners first, then the home guide banners not already there, in home order.
export const withHomeGuideBanners = <T extends { id: string; category?: string }>(discovery: readonly T[], home: readonly T[]): T[] => {
  const shown = new Set(discovery.map(banner => banner.id));
  return [...discovery, ...home.filter(banner => isGuideBanner(banner) && !shown.has(banner.id))];
};

export const bannerKindSchema = z.enum(["regular_live", "announcement"]);

export function isBannerHref(value: string): boolean {
  if (!value || /[\\\u0000-\u0020\u007f]/.test(value) || value.startsWith("//")) return false;
  try {
    const url = new URL(value, "https://kyaa.io");
    return !url.username && !url.password && (value.startsWith("/") || (/^https:\/\//i.test(value) && url.protocol === "https:"));
  } catch { return false; }
}

export function localizedBannerHref(href: string, locale: AppLocale): string {
  if (!isBannerHref(href)) throw new Error("Invalid banner link");
  if (!href.startsWith("/")) return href;
  const url = new URL(href, "https://kyaa.io");
  url.searchParams.set("locale", locale);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Two slots advertise one campaign when they lead to the same place or carry the same title. The slots have no campaign key column, so the
 * admin's title is the key: DEV 11/29 held one fan proof campaign whose middle banner led to the guide and whose side banner led to the tab.
 */
export function isSameBannerCampaign(a: Pick<HomeBanner, "href" | "title">, b: Pick<HomeBanner, "href" | "title">, locale: AppLocale): boolean {
  return a.title === b.title || localizedBannerHref(a.href, locale) === localizedBannerHref(b.href, locale);
}

const assetSchema = z.object({
  id: z.uuid(), url: safeAssetUrlSchema, width: z.number().int().positive(), height: z.number().int().positive(),
  mimeType: z.string(), revision: z.number().int().positive(),
}).strict();
const copyFields = {
  title: z.string().trim().max(160), description: z.string().trim().max(600),
  ctaLabel: z.string().trim().max(80), href: z.string().trim().max(2048).refine(v => !v || isBannerHref(v), "INVALID_LINK"),
  alt: z.string().trim().max(300),
};
/** A loop uploaded from the banner manager: an extensionless MP4/WebM pair under this public path (SceneVideo). */
export const HOME_BANNER_VIDEO_PREFIX = "/public-assets/cms-assets/home-banners/video/";
const videoPathSchema = z.string().regex(/^\/public-assets\/cms-assets\/home-banners\/video\/[a-z0-9][a-z0-9-]{0,118}$/);
const videoFields = { desktopVideo: videoPathSchema.nullable(), mobileVideo: videoPathSchema.nullable() };
/** Ratio pictures beside the wide (desktop) and landscape (mobile) ones: square 1:1 and portrait 3:5, both without words (the copy is HTML). */
const ratioImages = { squareImage: assetSchema.nullish(), portraitImage: assetSchema.nullish() };
export const bannerLocalizationSchema = z.object({
  ...copyFields, desktopImage: assetSchema.nullable(), mobileImage: assetSchema.nullable(), ...ratioImages, ...videoFields,
}).strict();
const writeLocalizationSchema = z.object({
  ...copyFields, desktopAssetId: z.uuid().nullable(), mobileAssetId: z.uuid().nullable(),
  squareAssetId: z.uuid().nullable().optional(), portraitAssetId: z.uuid().nullable().optional(), ...videoFields,
}).strict().refine(v => v.mobileVideo === null || v.desktopVideo !== null, "WIDE_VIDEO_REQUIRED");
export const adminHomeBannerSchema = z.object({
  ...bannerMetadata, ...popupSchedule, id: z.uuid(), kind: bannerKindSchema, celebrityId: z.uuid().nullable(),
  publicationStatus: z.enum(["draft", "published"]), sortOrder: z.number().int(), revision: z.number().int().positive(),
  localizations: z.object({ ko: bannerLocalizationSchema, en: bannerLocalizationSchema }).strict(),
}).strict();
export const homeBannerManagerDataSchema = z.object({
  items: z.array(adminHomeBannerSchema),
  celebrities: z.array(z.object({ id: z.uuid(), slug: z.string(), nameKo: z.string(), nameEn: z.string() }).strict()),
}).strict();
export const homeBannerSchema = z.object({
  entrantCount: z.number().int().nonnegative().nullish(),
  /** 래플 마감 뒤 글만 날짜로 바꾼 배너(signupRaffleBannerAt). 등록·저장하는 값이 아니다. */
  aftercare: z.boolean().optional(),
  ...bannerMetadata, ...popupSchedule, id: z.uuid(), kind: bannerKindSchema, celebrityId: z.uuid().nullable(),
  title: z.string().trim().min(1).max(160), description: copyFields.description,
  ctaLabel: z.string().trim().min(1).max(80), href: z.string().max(2048).refine(isBannerHref),
  alt: z.string().trim().min(1).max(300), desktopImage: assetSchema, mobileImage: assetSchema.nullable(), ...ratioImages,
  // Muted loop over the same scene, as extensionless MP4/WebM pairs (SceneVideo). The images stay as the poster and the fallback.
  video: z.object({ desktop: z.string().startsWith("/public-assets/"), mobile: z.string().startsWith("/public-assets/").nullable() }).strict().optional(),
}).strict();
export const homeBannerCommandSchema = z.discriminatedUnion("action", [
  z.object({
    ...bannerMetadata, ...popupSchedule, action: z.literal("save"), id: z.uuid().nullable(), expectedRevision: z.number().int().min(0),
    kind: bannerKindSchema, celebrityId: z.uuid().nullable(),
    localizations: z.object({ ko: writeLocalizationSchema, en: writeLocalizationSchema }).strict(),
  }).strict().refine(v => v.kind !== "regular_live" || v.celebrityId !== null, "CREATOR_REQUIRED")
    .refine(v => !isScheduledPopup(v.placement) || (
      v.kind === "announcement" && v.startsAt && v.endsAt &&
      Date.parse(v.startsAt) < Date.parse(v.endsAt) &&
      (v.placement === "chemi_promo_popup" ? isChemiPromoHref : isMemberEventHref)(v.localizations.ko.href) && v.localizations.ko.href === v.localizations.en.href
    ), "INVALID_EVENT_POPUP")
    .refine(v => v.id !== null || v.expectedRevision === 0, "INVALID_REVISION"),
  z.object({ action: z.literal("publication"), id: z.uuid(), expectedRevision: z.number().int().positive(), publicationStatus: z.enum(["draft", "published"]) }).strict(),
  z.object({ action: z.literal("reorder"), items: z.array(z.object({ id: z.uuid(), expectedRevision: z.number().int().positive() }).strict()).max(500) }).strict()
    .refine(v => new Set(v.items.map(i => i.id)).size === v.items.length, "DUPLICATE_BANNER"),
]);
export type HomeBanner = z.infer<typeof homeBannerSchema>;
/** One banner per slot of an area. A slot that is missing is empty and the page draws nothing there. */
export type BannerSlotMap = Partial<Record<BannerSlot, HomeBanner>>;
export type AdminHomeBanner = z.infer<typeof adminHomeBannerSchema>;
export type HomeBannerManagerData = z.infer<typeof homeBannerManagerDataSchema>;
export type HomeBannerCommand = z.infer<typeof homeBannerCommandSchema>;
export type BannerLocalization = z.infer<typeof bannerLocalizationSchema>;
export type BannerArt = z.infer<typeof assetSchema>;

/**
 * The banner picture whose ratio is closest to a box of `ratio` (width / height), so the box crops it the least.
 * Ratio set (HOME-SPONSOR-ASSETS-BY-RATIO-1204): wide ≈7:1 `desktopImage`, landscape ≈2.24:1 `mobileImage`, square 1:1, portrait 3:5.
 * On a tie the earlier picture of that order wins.
 */
export function bannerArtFor(banner: Pick<HomeBanner, "desktopImage" | "mobileImage" | "squareImage" | "portraitImage">, ratio: number): BannerArt {
  let best = banner.desktopImage;
  let distance = Infinity;
  for (const art of [banner.desktopImage, banner.mobileImage, banner.squareImage, banner.portraitImage]) {
    if (!art) continue;
    const next = Math.abs(Math.log(art.width / art.height / ratio));
    if (next < distance) { best = art; distance = next; }
  }
  return best;
}

/** Square and portrait pictures carry no words, so the card lays the HTML copy over them. */
export function isWordlessBannerArt(banner: Pick<HomeBanner, "squareImage" | "portraitImage">, art: BannerArt): boolean {
  return art.id === banner.squareImage?.id || art.id === banner.portraitImage?.id;
}

export function bannerPublicationIssues(banner: Pick<AdminHomeBanner, "kind" | "celebrityId" | "localizations">): string[] {
  const issues: string[] = [];
  if (banner.kind === "regular_live" && !banner.celebrityId) issues.push("celebrityId");
  for (const locale of ["ko", "en"] as const) {
    const row = banner.localizations[locale];
    for (const field of ["title", "ctaLabel", "alt"] as const) if (!row[field].trim()) issues.push(`${locale}.${field}`);
    if (!isBannerHref(row.href)) issues.push(`${locale}.href`);
    if (!row.desktopImage) issues.push(`${locale}.desktopImage`);
  }
  return issues;
}
