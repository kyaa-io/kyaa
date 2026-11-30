import { z } from "zod";
import { levelSchema } from "@/features/passport/domain/passport-read-model";
import { FAN_STAGE_KEYS, type FanStageKey } from "./fan-stage";

export const publicAuthorTierSchema = levelSchema;
export type PublicAuthorTier = z.infer<typeof publicAuthorTierSchema>;

/** The stage (silver-1 …) behind a public tier. A newer reader may send it; an older one or an unknown stage leaves it out, and the screen then names the tier only. */
export const publicAuthorStageSchema = z.enum(FAN_STAGE_KEYS).optional().catch(undefined);

/** A stage key from the database, kept only when it belongs to the tier shown beside it (a stage of another tier would print a wrong numeral). */
export function publicStageOf(tier: PublicAuthorTier, stage: unknown): FanStageKey | undefined {
  const found = z.enum(FAN_STAGE_KEYS).safeParse(stage);
  return found.success && found.data.startsWith(`${tier.toLowerCase()}-`) ? found.data : undefined;
}

/** A fan list that parses its rows strictly gets the stage only when asked with this header: a tab from before the stage does not send it. */
export const TIER_STAGE_REQUEST_HEADER = "X-Kyaa-Tier-Stage";
export const authorTierRequestHeaders = { "X-Kyaa-Author-Tiers": "1", [TIER_STAGE_REQUEST_HEADER]: "1" } as const;
