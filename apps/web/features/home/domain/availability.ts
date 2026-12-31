import "server-only";

export function adClickRewardEnabled() {
  return process.env.KYAA_AD_CLICK_REWARD_ENABLED === "true";
}
