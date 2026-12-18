import { z } from "zod";

/** kyaa wave round 2: the volunteer visit. Round 1 is the checked-in fan page of the 2026-10-22 event. */
export const WAVE_VOLUNTEER_NOTICE_SLUG = "kyaa-wave-volunteer-2";

/** Queries that open the participant space (the checked-in fan page: 덕질 진행·자기소개·친구·Live·응모·사진). Links inside it carry `tab`, QR links carry `code`,
 * the check-in return address carries `code`/`tab`. `round=1` alone is the round-1 meeting home, which everyone can read. */
const PARTICIPANT_SPACE_KEYS = ["tab", "section", "source", "news", "media", "month", "code", "friend", "authIntent"] as const;
export function opensWaveParticipantSpace(query: Readonly<Record<string, string | string[] | undefined>>): boolean {
  return PARTICIPANT_SPACE_KEYS.some(key => query[key] !== undefined);
}

export type WaveRound = 1 | 2;
/** The meeting home a `round` query opens. The bare address is the brand home; an unknown round falls back to it. */
export function waveMeetingRound(query: Readonly<Record<string, string | string[] | undefined>>): WaveRound | null {
  return query.round === "1" ? 1 : query.round === "2" ? 2 : null;
}

/** `round=2&step=apply` opens the round-2 sign-up (the detail page behind the meeting home's 참여하기). */
export function opensWaveApply(query: Readonly<Record<string, string | string[] | undefined>>): boolean {
  return query.round === "2" && query.step === "apply";
}

/** Donation amount in won. Required when the applicant says yes to sponsoring and absent when they say no. */
export const SPONSOR_AMOUNT_MAX = 100_000_000;

const singleLine = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\x00-\x1f\x7f]/u.test(value));
export const volunteerInputSchema = z.object({
  idempotencyKey: z.uuid().transform(value => value.toLowerCase()),
  locale: z.enum(["ko", "en"]),
  name: singleLine(80),
  phone: singleLine(32).refine(value => /^\+?[0-9 ()-]+$/u.test(value)),
  email: z.email().max(254).refine(value => !/[\r\n]/u.test(value)),
  affiliation: singleLine(120),
  sponsorIntent: z.boolean(),
  sponsorAmount: z.number().int().min(1).max(SPONSOR_AMOUNT_MAX).nullable(),
  consent: z.literal(true),
}).strict().refine(value => value.sponsorIntent === (value.sponsorAmount !== null), { path: ["sponsorAmount"] });
export type VolunteerInput = z.infer<typeof volunteerInputSchema>;

export const volunteerApplicantSchema = z.object({
  id: z.uuid(),
  round: z.literal(2),
  name: z.string().min(1).max(80),
  affiliation: z.string().min(1).max(120),
  phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/),
  email: z.email().max(254),
  sponsorIntent: z.boolean(),
  sponsorAmount: z.number().int().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
}).strict();
export const volunteerApplicantsSchema = z.object({ applicants: z.array(volunteerApplicantSchema) }).strict();
export type VolunteerApplicant = z.infer<typeof volunteerApplicantSchema>;

/** `open`: the form takes applications. `soon`: the database does not have the table yet. `closed`: past the deadline. */
export type VolunteerFormState = "open" | "soon" | "closed";
