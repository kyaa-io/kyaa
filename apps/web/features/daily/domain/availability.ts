import "server-only";

/** The 일상 tab's switch: closed everywhere unless KYAA_DAILY_TAB is "true". Off, the tabs and pages are as before. */
export function dailyTabEnabled() {
  return process.env.KYAA_DAILY_TAB === "true";
}
