import { z } from "zod";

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
