import { isAwsHosting } from "@/server/config/hosting";
import { appOriginForRequest } from "@/server/config/app-origin";
import { requestHashSecret } from "@/server/inquiries/fanmeeting-route";
import { createClient } from "@/server/data/client";
import { loadServerEnv } from "@/server/config/env";
import { createVolunteerHandler, createVolunteerRepository, volunteerFailure } from "@/server/wave-volunteer/volunteer-route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const env = loadServerEnv();
    const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5_000) }) },
    });
    return createVolunteerHandler({ repository: createVolunteerRepository(database), secret: requestHashSecret(env), vercel: process.env.VERCEL === "1", aws: isAwsHosting(), appOrigin: isAwsHosting() ? appOriginForRequest(request, env.NEXT_PUBLIC_APP_URL) : undefined, localDevelopment: process.env.NODE_ENV === "development" })(request);
  } catch { return volunteerFailure("VOLUNTEER_UNAVAILABLE"); }
}
