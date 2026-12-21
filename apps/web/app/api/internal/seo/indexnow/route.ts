import { after } from "next/server";
import { cronOwnerResponse } from "@/server/cron/owner";
import { loadServerEnv } from "@/server/config/env";
import { createClient } from "@/server/data/client";
import { createIndexNowHandler, runIndexNow } from "@/server/seo/indexnow";
import { createIndexNowStoreFromEnvironment } from "@/server/seo/indexnow-store";
import { loadSearchPublicationSnapshot } from "@/server/seo/publication-snapshot";
import { createWaveLikeDigestNotifier } from "@/server/wave-volunteer/like-digest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The hourly kyaa wave like summary rides on this 5-minute schedule instead of a schedule of its own (it ends 1/26). Off unless both the KYAA-ALERT room and its member bot are set. */
async function sendWaveLikeDigest() {
  try {
    const env = loadServerEnv();
    if (!env.TELEGRAM_KYAA_ALERT_BOT_TOKEN || !env.TELEGRAM_KYAA_ALERT_CHAT_ID) return;
    const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5_000) }) },
    });
    await createWaveLikeDigestNotifier({ client: database, botToken: env.TELEGRAM_KYAA_ALERT_BOT_TOKEN, chatId: env.TELEGRAM_KYAA_ALERT_CHAT_ID, appOrigin: env.NEXT_PUBLIC_APP_URL })();
  } catch { console.error("WAVE_LIKE_DIGEST_UNAVAILABLE"); }
}

export async function GET(request: Request) {
  const ownership = cronOwnerResponse(request);
  if (ownership) return ownership;
  const response = await createIndexNowHandler({
    secret: process.env.CRON_SECRET,
    production: process.env.VERCEL_ENV === "production" || (process.env.HOSTING_PROVIDER === "aws" && process.env.APP_ENV === "prod"),
    execute: () => runIndexNow({ store: createIndexNowStoreFromEnvironment, loadSnapshot: loadSearchPublicationSnapshot }),
  })(request);
  if (response.status !== 401) after(sendWaveLikeDigest);
  return response;
}
