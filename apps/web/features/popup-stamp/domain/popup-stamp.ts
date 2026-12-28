import { z } from "zod";

/** Attendance codes skip 0/O and 1/I so a code read off a sign is typed once. */
export const POPUP_STAMP_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}$/;
export const popupStampSlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60);
export const popupStampCodeSchema = z.string().trim().toUpperCase().regex(POPUP_STAMP_CODE_PATTERN);

export function popupStampPath(slug: string) {
  return `/events/popup/${slug}`;
}

export function popupStampQrUrl(origin: string, slug: string, booth: { position: number; code: string }) {
  const url = new URL(popupStampPath(slug), origin);
  url.search = new URLSearchParams({
    code: booth.code, utm_source: "popup_qr", utm_medium: "offline", utm_campaign: slug, utm_content: `booth${booth.position}`,
  }).toString();
  return url.href;
}

/** The code a booth QR carries: `https://<this site>/events/popup/<slug>?code=XXXX`. Anything else is not ours. */
export function popupStampCodeFromQr(value: string, origin: string, slug: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.origin !== origin || url.pathname.replace(/\/$/, "") !== popupStampPath(slug)) return null;
    const code = popupStampCodeSchema.safeParse(url.searchParams.get("code") ?? "");
    return code.success ? code.data : null;
  } catch { return null; }
}

const instant = z.string().min(1);
const sitePath = z.string().regex(/^\/[a-z0-9/_.-]+$/);
const httpsUrl = z.string().regex(/^https:\/\/\S+$/);

export const popupStampBoothSchema = z.object({
  position: z.number().int().min(1).max(20),
  brandKey: z.string(),
  brandName: z.string(),
  brandUrl: httpsUrl.nullable(),
  logoUrl: sitePath.nullable(),
  pageSlug: popupStampSlugSchema.nullable(),
  checkedAt: instant.nullable(),
});
export const popupStampPrizeSchema = z.object({
  position: z.number().int(),
  brandKey: z.string(),
  itemName: z.string(),
  quantity: z.number().int().positive(),
  imageUrl: sitePath.nullable(),
  productUrl: httpsUrl.nullable(),
});
export const popupStampStateSchema = z.object({
  slug: popupStampSlugSchema,
  title: z.string(),
  venue: z.object({ ko: z.string(), en: z.string() }),
  hours: z.string(),
  startsAt: instant,
  endsAt: instant,
  announceOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  noticeSlug: z.string().nullable(),
  posterUrl: sitePath.nullable(),
  hostPageSlug: popupStampSlugSchema.nullable(),
  booths: z.array(popupStampBoothSchema),
  prizes: z.array(popupStampPrizeSchema),
  entered: z.boolean().nullable(),
});
export type PopupStampState = z.infer<typeof popupStampStateSchema>;
export type PopupStampBooth = z.infer<typeof popupStampBoothSchema>;
export type PopupStampPrize = z.infer<typeof popupStampPrizeSchema>;

/** What a check-in, a share, a like or a comment paid (the fan board's `reward`). Points 0 with a reason: nothing paid and why. */
export const popupStampRewardSchema = z.object({
  points: z.number().int().nonnegative(),
  stamps: z.number().int().nonnegative(),
  skippedReason: z.enum(["too_short", "daily_limit", "same_body", "passport_required"]).optional(),
}).strict();
export type PopupStampReward = z.infer<typeof popupStampRewardSchema>;
export const popupStampShareSchema = z.object({ reward: popupStampRewardSchema.optional() }).strict();

export const popupStampCheckInSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("closed") }),
  z.object({ status: z.literal("rate_limited") }),
  z.object({ status: z.literal("wrong_code"), attemptsLeft: z.number().int().min(0) }),
  z.object({
    status: z.enum(["checked_in", "already"]),
    position: z.number().int(),
    brandKey: z.string(),
    brandName: z.string(),
    stamped: z.number().int(),
    total: z.number().int(),
    entered: z.boolean(),
    newlyEntered: z.boolean(),
    reward: popupStampRewardSchema.optional(),
  }),
]);
export type PopupStampCheckIn = z.infer<typeof popupStampCheckInSchema>;

export const popupStampAdminSchema = z.object({
  slug: z.string(),
  title: z.string(),
  startsAt: instant,
  endsAt: instant,
  announceOn: z.string(),
  booths: z.array(z.object({ position: z.number().int(), brandName: z.string(), code: z.string(), checkins: z.number().int() })),
  participants: z.number().int(),
  entries: z.number().int(),
  prizes: z.array(z.object({ position: z.number().int(), brandKey: z.string(), itemName: z.string(), quantity: z.number().int() })),
  winners: z.array(z.object({ prizePosition: z.number().int(), appUserId: z.string(), email: z.string().nullable(), drawnAt: instant })),
});
export type PopupStampAdmin = z.infer<typeof popupStampAdminSchema>;
