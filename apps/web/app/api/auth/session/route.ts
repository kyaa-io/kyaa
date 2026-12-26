import { z } from "zod";
import { AuthError } from "../../../../features/auth/domain/auth-errors";
import { preferredLocaleSchema } from "../../../../features/profile/domain/preferred-locale";
import { createPrivyNodeSessionResolver } from "../../../../server/auth/privy-node-verifier";
import { syncAuthenticatedSession } from "../../../../server/auth/session-sync";
import { createSupabaseSessionSyncRepository } from "../../../../server/auth/supabase-session-sync-repository";
import { sessionWalletDeferRequested } from "../../../../server/auth/session-wallet-defer";
import { loadServerEnv } from "../../../../server/config/env";
import { signupTouches } from "../../../../features/analytics/domain/signup-first-touch";
import { AppleReauthenticationRequiredError } from "../../../../server/auth/apple-notifications/apple-lifecycle";
import {
  createSessionTimingDiagnostics,
  normalizedSessionError,
} from "../../../../server/auth/session-diagnostics";
import {
  reportRecoveryFailure,
  withOperationDeadline,
} from "../../../../features/reliability/client/request-deadline";

export const dynamic = "force-dynamic";
const sessionRequestSchema = z.object({ locale: preferredLocaleSchema, createMissingWallet: z.boolean().optional() }).strict();
const SESSION_REQUEST_TIMEOUT_MS = 30_000;

export async function POST(request: Request): Promise<Response> {
  const env = loadServerEnv();
  const diagnostics = createSessionTimingDiagnostics({ timeoutMs: SESSION_REQUEST_TIMEOUT_MS });
  try {
    const rawBody = await request.text();
    const requested = rawBody ? sessionRequestSchema.parse(JSON.parse(rawBody)) : null;
    const requestedLocale = requested?.locale ?? "ko";
    const includeAppUserId = request.headers.get("X-Kyaa-Reward-Contract") === "fan-point-v1";
    const synchronized = await withOperationDeadline(syncAuthenticatedSession({
      authorization: request.headers.get("authorization") ?? "",
      chainId: env.GIWA_CHAIN_ID,
      preferredLocale: requestedLocale,
      includeAppUserId,
      createMissingWallet: requested?.createMissingWallet,
      deferWallet: sessionWalletDeferRequested(request.headers),
      resolver: diagnostics.wrapResolver(createPrivyNodeSessionResolver({
        appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET,
        appEnvironment: env.PRIVY_APP_ENVIRONMENT,
        testAccountLoginEnabled: env.PRIVY_TEST_ACCOUNT_LOGIN_ENABLED, appleLoginEnabled: env.PRIVY_APPLE_LOGIN_ENABLED,
      })),
      repository: diagnostics.wrapRepository(createSupabaseSessionSyncRepository({
        url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
        // First-visit cookies from the proxy, or what this request shows; the database keeps them only for a new account.
        touches: signupTouches(request.headers, new Date()),
      })),
    }), SESSION_REQUEST_TIMEOUT_MS);
    const { appUserId, walletPending, ...profile } = synchronized;
    if (includeAppUserId && !z.uuid().safeParse(appUserId).success) {
      throw new Error("Session synchronization returned an invalid owner");
    }
    diagnostics.success();
    const body = { profile, ...(includeAppUserId ? { appUserId } : {}), ...(walletPending ? { walletPending: true } : {}) };
    return Response.json(body, { status: 200, headers: { "cache-control": "no-store", vary: "Authorization" } });
  } catch (error) {
    diagnostics.failure(error);
    try {
      reportRecoveryFailure("session.request", error);
    } catch {
      // Logging must not replace the authentication response.
    }
    const logError = normalizedSessionError(error, SESSION_REQUEST_TIMEOUT_MS);
    try {
      console.error("[auth/session] synchronization failed", {
        name: logError.name,
        code: logError.code,
        ...(logError.reason ? { reason: logError.reason } : {}),
      });
    } catch {
      // Logging must not replace the authentication response.
    }
    const invalidRequest =
      error instanceof SyntaxError ||
      (error instanceof Error && error.name === "ZodError");
    const status = invalidRequest ? 400 : error instanceof AuthError ? error.status : 503;
    const code = invalidRequest ? "INVALID_SESSION_REQUEST" : error instanceof AuthError ? error.code : "SESSION_SYNC_FAILED";
    return Response.json({ error: {
      code,
      ...(error instanceof AppleReauthenticationRequiredError ? { providers: error.providers } : {}),
    } }, { status, headers: { "cache-control": "no-store" } });
  }
}
