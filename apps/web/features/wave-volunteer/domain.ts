import { z } from "zod";

/** kyaa wave round 2: the volunteer visit. Round 1 is the checked-in fan page of the 2026-10-22 event. */
export const WAVE_VOLUNTEER_NOTICE_SLUG = "kyaa-wave-volunteer-2";

/** Queries that open round 1 (the checked-in fan page) instead of the round hub. Links inside round 1 carry `tab` or `round=1` (`waveRoundOneHref`),
 * QR links carry `code`, and the check-in return address carries `round=1`. */
const ROUND_ONE_KEYS = ["tab", "section", "source", "news", "media", "month", "code", "friend", "authIntent"] as const;
export function opensWaveRoundOne(query: Readonly<Record<string, string | string[] | undefined>>): boolean {
  return query.round === "1" || ROUND_ONE_KEYS.some(key => query[key] !== undefined);
}

/** `round=2` opens the round-2 event page (details, likes, sign-up) that the hub's banner leads to. The bare address is the hub. */
export function opensWaveRoundTwo(query: Readonly<Record<string, string | string[] | undefined>>): boolean {
  return query.round === "2";
}

const singleLine = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\x00-\x1f\x7f]/u.test(value));
export const volunteerInputSchema = z.object({
  idempotencyKey: z.uuid().transform(value => value.toLowerCase()),
  locale: z.enum(["ko", "en"]),
  name: singleLine(80),
  phone: singleLine(32).refine(value => /^\+?[0-9 ()-]+$/u.test(value)),
  email: z.email().max(254).refine(value => !/[\r\n]/u.test(value)),
  affiliation: singleLine(120),
  sponsorIntent: z.boolean(),
  consent: z.literal(true),
}).strict();
export type VolunteerInput = z.infer<typeof volunteerInputSchema>;

export const volunteerApplicantSchema = z.object({
  id: z.uuid(),
  round: z.literal(2),
  name: z.string().min(1).max(80),
  affiliation: z.string().min(1).max(120),
  phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/),
  email: z.email().max(254),
  sponsorIntent: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
}).strict();
export const volunteerApplicantsSchema = z.object({ applicants: z.array(volunteerApplicantSchema) }).strict();
export type VolunteerApplicant = z.infer<typeof volunteerApplicantSchema>;

/** `open`: the form takes applications. `soon`: the database does not have the table yet. `closed`: past the deadline. */
export type VolunteerFormState = "open" | "soon" | "closed";
