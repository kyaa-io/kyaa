import { z } from "zod";
import { myRewardSchema } from "../../benefit/domain/my-reward";
import { giftUnreadSchema } from "../../gifts/domain/gift";
import { FAN_TIERS } from "../../rewards/domain/reward-policy";
import { fanStageProgressSchema } from "../../rewards/domain/fan-stage";
import type { PhotoSet } from "../../media/domain/public-image";

const safeImageUrl = z.string().min(1).refine((value) => value.startsWith("/") || value.startsWith("https://"));
const dateTime = z.string().datetime({ offset: true });
const uuid = z.string().uuid();

const liveItemSchema = z.object({
  id: uuid,
  slug: z.string().trim().min(1),
  title: z.string().trim().min(1),
  startsAt: dateTime,
  effectiveStatus: z.enum(["scheduled", "live", "ended", "cancelled"]),
  attended: z.boolean(),
}).strict();

const ownerCreatorSchema = z.object({
  celebrity: z.object({
    slug: z.string(),
    name: z.string(),
    image: safeImageUrl,
    imagePosition: z.string().trim().min(1).max(100).optional(),
    photos: z.custom<PhotoSet>().optional(),
  }).strict(),
  relationship: z.enum(["passport", "first_reaction_only"]),
  passport: z.object({
    id: uuid,
    tier: z.enum(FAN_TIERS),
    score: z.number().int().nonnegative(),
    remainingToNextTier: z.number().int().nonnegative(),
    stageProgress: fanStageProgressSchema.nullable().optional(),
    /** Hearts collected in this creator's community (passport_hearts: claimed passport pages plus the one-time stamp conversion).
     * Only with `hearts=1`; the deployed web parses this object strictly, so the key is never sent unasked. */
    hearts: z.number().int().nonnegative().optional(),
  }).strict().nullable(),
  ticketBalance: z.number().int().nonnegative(),
  firstReaction: z.object({ completedAt: dateTime, txHash: z.string().trim().min(1).nullable() }).strict().nullable(),
}).strict();

export const ownerMySummarySchema = z.object({
  profile: z.object({ nickname: z.string().nullable() }).strict(),
  creators: z.array(ownerCreatorSchema),
  live: z.object({ upcoming: z.array(liveItemSchema), history: z.array(liveItemSchema) }).strict(),
  rewards: z.object({
    availableCount: z.number().int().nonnegative(),
    entries: z.number().int().nonnegative(),
    items: z.array(myRewardSchema),
  }).strict(),
  collection: z.object({
    passportCount: z.number().int().nonnegative(),
    stampCount: z.number().int().nonnegative(),
    collectibleCount: z.number().int().nonnegative(),
    recent: z.array(z.object({
      kind: z.enum(["stamp", "collectible"]),
      id: uuid,
      title: z.string().trim().min(1),
      occurredAt: dateTime,
      href: z.string().regex(/^\/(?:passports\/[0-9a-f-]{36}|live\/[a-z0-9-]+)$/),
    }).strict()).max(12),
  }).strict(),
  /** Unread notifications the fan can open now, counted up to 100 (100 means 100 or more; screens show 99+). */
  unreadNotificationCount: z.number().int().nonnegative(),
  /** The one favorite the fan named in MY (fan_profile_public_fields, read_owned_fan_profile_public). Only with `hearts=1`, like the hearts. */
  favorite: z.object({ slug: z.string().min(1), name: z.string() }).strict().nullable().optional(),
  /** Unread gifts (published raffle wins the fan has not opened). Only with `gifts=1`, like the hearts: the deployed web parses the summary strictly. */
  gifts: giftUnreadSchema.optional(),
  /** True when the fan holds an active channel operator grant. Only with `operator=1`, like the hearts. It only decides whether
   * the web asks /api/operator/channels (403 for everyone else); that route still decides what the fan may do. */
  operator: z.boolean().optional(),
}).strict();

export const mySummarySchema = ownerMySummarySchema.extend({
  creators: z.array(ownerCreatorSchema.extend({
    celebrity: ownerCreatorSchema.shape.celebrity.extend({ isPublic: z.boolean() }),
  })),
});

export type OwnerMySummary = z.infer<typeof ownerMySummarySchema>;

/** The one summary address of the web app, so every screen shares one read (stages and hearts included). */
export function mySummaryPath(contentLocale: string) {
  return `/api/me/summary?locale=${contentLocale}&tierStages=1&hearts=1&gifts=1&operator=1` as const;
}
export type MySummary = z.infer<typeof mySummarySchema>;

/** Order eligible server-provided reservations without promoting public LIVE records. */
export function prioritizeReservedLives(
  events: MySummary["live"]["upcoming"],
  now = Date.now(),
) {
  const rank = (event: MySummary["live"]["upcoming"][number]) => {
    if (event.effectiveStatus === "live") return 0;
    return 1;
  };
  return events
    .filter((event) => event.effectiveStatus === "live" || (event.effectiveStatus === "scheduled" && Date.parse(event.startsAt) > now))
    .toSorted((left, right) => {
    const rankDifference = rank(left) - rank(right);
    if (rankDifference) return rankDifference;
    const leftStart = Date.parse(left.startsAt);
    const rightStart = Date.parse(right.startsAt);
    const newestFirst = rank(left) !== 1;
    return (newestFirst ? rightStart - leftStart : leftStart - rightStart) || left.id.localeCompare(right.id);
    });
}
