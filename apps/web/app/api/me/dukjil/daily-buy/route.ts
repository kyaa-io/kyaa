import { loadServerEnv } from "@/server/config/env";
import { requestHashSecret } from "@/server/inquiries/fanmeeting-route";
import { dailyTabEnabled } from "@/features/daily/domain/availability";
import { adClickRewardEnabled } from "@/features/home/domain/availability";
import { createDukjilRouteHandlers } from "@/server/dukjil/dependencies";
import { dukjilFailure } from "@/server/dukjil/routes";

export const dynamic = "force-dynamic";
const unavailable = () => new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });

export async function GET(request: Request) {
  if (!dailyTabEnabled() || !adClickRewardEnabled()) return unavailable();
  try { return await createDukjilRouteHandlers().dailyBuyToday(request); }
  catch (error) { return dukjilFailure(error); }
}

// Guest clicks and clicks with rewards disabled are still counted.
export async function POST(request: Request) {
  if (!dailyTabEnabled()) return unavailable();
  try { return await createDukjilRouteHandlers().dailyBuy(request, adClickRewardEnabled(), requestHashSecret(loadServerEnv())); }
  catch (error) { return dukjilFailure(error); }
}
