import { z } from "zod";

/**
 * utm_campaign and utm_content are names we pick (raffle-x-ads, v2-soldout, f-scream), so they are accepted by shape
 * instead of from a list that drops every new ad. Anything that could hold a person or an address is dropped:
 * URLs, emails, spaces and non-ASCII text cannot match, and a long run of digits (a member id, phone number or
 * timestamp) is refused.
 */
const UTM_TAG_SHAPE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const LONG_DIGITS = /\d{9,}/;
const UUID_LIKE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

export const utmTagSchema = z.string().regex(UTM_TAG_SHAPE)
  .refine((value) => !LONG_DIGITS.test(value) && !UUID_LIKE.test(value));

/** Lower-cases and trims the address value, then returns it only when it is a safe tag name. */
export function utmTagValue(value: string | null | undefined): string | undefined {
  return utmTagSchema.safeParse(value?.trim().toLowerCase()).data;
}
