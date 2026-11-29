import "server-only";
import { fanTierPolicySchema, type FanTierPolicy } from "@/features/rewards/domain/fan-tier-policy";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";

/** The guide pages read the schedule in force. Null when it cannot be read (an older database or no database): they then keep the earlier wording. */
export async function readFanTierPolicy(): Promise<FanTierPolicy | null> {
  try { return fanTierPolicySchema.parse(await createFanpageDependencies().rpc("read_fan_tier_policy", {})); }
  catch (error) {
    console.error("fan_tier_policy_unavailable", error instanceof Error ? error.message : error);
    return null;
  }
}
