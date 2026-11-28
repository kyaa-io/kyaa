import { createClient } from "@/server/data/client";
import { createPrivyNodeAccessVerifier } from "@/server/auth/privy-node-verifier";
import { loadServerEnv } from "@/server/config/env";
import { authorizeFanRequest } from "@/server/fan-auth/fan-auth-gate";
import { createSupabaseFanAuthRepository } from "@/server/fan-auth/supabase-fan-auth-repository";
import { memberTiersUnavailable, readMemberTiers } from "@/server/member-tiers/routes";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const env = loadServerEnv();
    const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    return await readMemberTiers(request, {
      authorize: (authorization) => authorizeFanRequest({
        authorization,
        verifier: createPrivyNodeAccessVerifier({ appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET, appEnvironment: env.PRIVY_APP_ENVIRONMENT, testAccountLoginEnabled: env.PRIVY_TEST_ACCOUNT_LOGIN_ENABLED, appleLoginEnabled: env.PRIVY_APPLE_LOGIN_ENABLED }),
        repository: createSupabaseFanAuthRepository({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY }, database),
      }),
      async rpc(name, args) { const { data, error } = await database.rpc(name, args); if (error) throw new Error(error.message); return data; },
    });
  } catch {
    return memberTiersUnavailable();
  }
}
