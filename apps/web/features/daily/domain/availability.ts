import "server-only";

/** The 일상 tab's switch: closed everywhere unless KYAA_DAILY_TAB is "true". Off, the tabs and pages are as before. */
export function dailyTabEnabled() {
  return process.env.KYAA_DAILY_TAB === "true";
}

/** The creator's own items on 일상 (DEV only; the deploy script refuses "true" anywhere else). Needs the tab itself. */
export function dailyCreatorInputEnabled() {
  return dailyTabEnabled() && process.env.KYAA_DAILY_CREATOR_INPUT === "true";
}
