import "server-only";
import { createPrivyNodeAccessVerifier } from "../auth/privy-node-verifier";
import { authorizeAdminSession } from "../admin/admin-session-gate";
import { createSupabaseAdminSessionRepository } from "../admin/supabase-admin-session-repository";
import { loadServerEnv } from "../config/env";
import { authorizeChannelSession } from "../operator/channel-operator-gate";
import { createSupabaseChannelOperatorRepository } from "../operator/supabase-channel-operator-repository";
import { createPublicImageRepository } from "../media/public-image-repository";
import { attachLinkCards, readLinkCard } from "./link-card";
import { createNoticeRepository } from "./notice-repository";

/** The picture of an address line is kept as our own public file; a channel operator is not an admin, so no admin upload record is made. */
function linkCardReader(env: ReturnType<typeof loadServerEnv>) {
  const images = createPublicImageRepository({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY });
  return (bodies: Record<string, unknown>[]) => attachLinkCards(bodies, href => readLinkCard(href, { registerImage: bytes => images.normalizeAndStore(bytes) }));
}

export function createNoticeDependencies() {
  const env = loadServerEnv();
  const verifier = createPrivyNodeAccessVerifier({ appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET, appEnvironment: env.PRIVY_APP_ENVIRONMENT, testAccountLoginEnabled: env.PRIVY_TEST_ACCOUNT_LOGIN_ENABLED, appleLoginEnabled: env.PRIVY_APPLE_LOGIN_ENABLED });
  const sessions = createSupabaseAdminSessionRepository({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY });
  return {
    attachLinkCards: linkCardReader(env),
    repository: createNoticeRepository({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY }),
    authorize: (input: { authorization: string; correlationId: string }) =>
      authorizeAdminSession({ ...input, verifier, repository: sessions }),
  };
}

export function createOperatorNoticeDependencies() {
  const env = loadServerEnv();
  const verifier = createPrivyNodeAccessVerifier({ appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET, appEnvironment: env.PRIVY_APP_ENVIRONMENT, testAccountLoginEnabled: env.PRIVY_TEST_ACCOUNT_LOGIN_ENABLED, appleLoginEnabled: env.PRIVY_APPLE_LOGIN_ENABLED });
  const operators = createSupabaseChannelOperatorRepository({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY });
  return {
    attachLinkCards: linkCardReader(env),
    repository: createNoticeRepository({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY }),
    authorize: (input: { authorization: string; correlationId: string; celebrityId: string }) =>
      authorizeChannelSession({ ...input, verifier, repository: operators }),
  };
}
