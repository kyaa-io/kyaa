import { after } from "next/server";
import { cronOwnerResponse } from "@/server/cron/owner";
import { createClient } from "@/server/data/client";
import { loadServerEnv } from "../../../../../server/config/env";
import { loadInstagramConfig } from "../../../../../server/instagram/config";
import { tokenVault } from "../../../../../server/instagram/crypto";
import { createInstagramDependencies } from "../../../../../server/instagram/dependencies";
import { createInstagramLiveRepository } from "../../../../../server/instagram/live-repository";
import { syncInstagramLive } from "../../../../../server/instagram/live-sync";
import { createGetInstagramLiveSyncHandler } from "../../../../../server/instagram/live-sync-route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const ownership = cronOwnerResponse(request);
  if (ownership) return ownership;
  const response = await createGetInstagramLiveSyncHandler({
    secret: process.env.CRON_SECRET,
    enabled: process.env.INSTAGRAM_INTEGRATION_ENABLED === "true",
    run: async () => {
      const config = loadInstagramConfig();
      const env = loadServerEnv();
      const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      return syncInstagramLive({ repository: createInstagramLiveRepository(db), vault: tokenVault(config.encryptionKey), graphVersion: config.graphVersion });
    },
  })(request);
  // This one-minute task also sends queued comment DMs: retries and whatever the hourly limit held back.
  if (response.status !== 401 && process.env.INSTAGRAM_APP_ID) after(async () => {
    try { await createInstagramDependencies({ allowDisabled: true }).commentDm.drain(); }
    catch { console.warn("instagram_comment_dm_drain_failed"); }
  });
  return response;
}
