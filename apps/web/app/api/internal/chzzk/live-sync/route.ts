import { cronOwnerResponse } from "@/server/cron/owner";
import { createClient } from "@/server/data/client";
import { loadServerEnv } from "../../../../../server/config/env";
import { createPublishedContentRepositoryFromEnvironment } from "../../../../../server/content/published-content-repository";
import { createChzzkLiveRepository } from "../../../../../server/chzzk/live-repository";
import { syncChzzkLive } from "../../../../../server/chzzk/live-sync";
import { createSlowScanAlert } from "../../../../../server/chzzk/slow-scan-alert";
import { createGetChzzkLiveSyncHandler } from "../../../../../server/chzzk/live-sync-route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const alertSlowScan = createSlowScanAlert();
export async function GET(request: Request) {
  const ownership = cronOwnerResponse(request);
  if (ownership) return ownership;
  return createGetChzzkLiveSyncHandler({
    secret: process.env.CRON_SECRET, enabled: process.env.CHZZK_LIVE_ENABLED === "true",
    run: async () => {
      const env = loadServerEnv();
      if (!env.CHZZK_CLIENT_ID || !env.CHZZK_CLIENT_SECRET) throw new Error("CHZZK credentials unavailable");
      const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      return syncChzzkLive({
        celebrities: await createPublishedContentRepositoryFromEnvironment().list("ko"), repository: createChzzkLiveRepository(db), clientId: env.CHZZK_CLIENT_ID, clientSecret: env.CHZZK_CLIENT_SECRET,
        onScan: async (result, stored) => {
          console.info(JSON.stringify({ event: "chzzk_live_scan", ...result, stored }));
          await alertSlowScan({ ...result, stored }, { botToken: env.TELEGRAM_KYAA_ALERT_BOT_TOKEN, chatId: env.TELEGRAM_KYAA_ALERT_CHAT_ID });
        },
      });
    },
  })(request);
}
