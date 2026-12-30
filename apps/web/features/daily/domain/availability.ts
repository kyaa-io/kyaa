import "server-only";
import { chemiPreview } from "@/features/chemi/domain/availability";

/** The 일상 tab's switch. KYAA_DAILY_TAB decides when set ("true" opens, anything else closes); unset, it is open only where the
 * other previews are (DEV, preview, local), so production keeps today's tabs until the value is set. */
export function dailyTabEnabled() {
  const value = process.env.KYAA_DAILY_TAB;
  return value === undefined ? chemiPreview() : value === "true";
}
