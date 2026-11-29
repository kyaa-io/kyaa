import { z } from "zod";
import { FAN_STAGE_KEYS } from "./fan-stage";
import { FAN_TIERS } from "./reward-policy";

/** The tier schedule in force (read_fan_tier_policy, 20270117300000): the policy version, the minimum of every stage and the daily free games per tier. */
export const fanTierPolicySchema = z.object({
  policyVersion: z.number().int().positive(),
  stages: z.array(z.object({ key: z.enum(FAN_STAGE_KEYS), minimumScore: z.number().int().nonnegative() }).strict()),
  freeGames: z.record(z.enum(FAN_TIERS), z.number().int().positive()),
}).strict();
export type FanTierPolicy = z.infer<typeof fanTierPolicySchema>;

/** From this policy version a stage is reached by cumulative stamps, and Gold and above need the true fan. */
export const STAMP_TIER_POLICY_VERSION = 4;
