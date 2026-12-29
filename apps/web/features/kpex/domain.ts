import { z } from "zod";
import { APP_LOCALES } from "@/i18n/locales";

export const KPEX_SLUG = "kpex";
export const KPEX_CONSENT_VERSION = "kpex-alert-2026-12";
export const KPEX_OFFICIAL_URL = "https://kpexevents.com/";

export const isKpexSlug = (slug: string | null | undefined) => slug === KPEX_SLUG;

/** Same address rule as the database check on kpex_ticket_alerts.email_normalized. */
export const kpexEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const kpexAlertInputSchema = z.object({
  locale: z.enum(["ko", "en"]),
  email: z.string().trim().max(254).regex(kpexEmailPattern),
  consent: z.literal(true),
}).strict();
export type KpexAlertInput = z.infer<typeof kpexAlertInputSchema>;

export type KpexAlertState = "idle" | "pending" | "subscribed" | "invalid" | "unavailable" | "limited";

export const KPEX_LEAD_CONSENT_VERSION = "kpex-lead-2026-12";
/** Broadcast sponsorship comes first: it is what the page recruits for above all. */
export const kpexInterests = ["broadcast", "booth", "both", "other"] as const;
export type KpexInterest = (typeof kpexInterests)[number];
/** Same order as the K category tiles; the database check lists the same keys. */
export const kpexCategoryKeys = ["kpop", "kdrama", "kcomics", "kbeauty", "kfood", "kgaming", "ktourism", "kbusiness"] as const;
export type KpexCategory = (typeof kpexCategoryKeys)[number];

const oneLine = (max: number) => z.string().trim().min(1).max(max).refine((value) => !/[\x00-\x1f\x7f]/.test(value));
export const kpexPhonePattern = /^[0-9+()\-. ]{5,40}$/;
export const kpexLeadInputSchema = z.object({
  idempotencyKey: z.uuid(),
  locale: z.enum(APP_LOCALES),
  interest: z.enum(kpexInterests),
  company: oneLine(120),
  name: oneLine(80),
  email: z.string().trim().max(254).regex(kpexEmailPattern),
  phone: z.string().trim().regex(kpexPhonePattern).optional(),
  categories: z.array(z.enum(kpexCategoryKeys)).max(kpexCategoryKeys.length).refine((list) => new Set(list).size === list.length),
  message: z.string().trim().min(1).max(3000).refine((value) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)).optional(),
  consent: z.literal(true),
}).strict();
export type KpexLeadInput = z.infer<typeof kpexLeadInputSchema>;
export type KpexLeadField = "interest" | "company" | "name" | "email" | "phone" | "consent";
