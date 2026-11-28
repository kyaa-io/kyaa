import { AuthError } from "../../features/auth/domain/auth-errors";
import type { CanonicalPrivyIdentity, CanonicalWallet } from "../../features/auth/domain/identity";
import type { FanProfile } from "../../features/profile/domain/profile";
import type { PreferredLocale } from "../../features/profile/domain/preferred-locale";

export interface PrivySessionResolveOptions {
  /** The browser gave up creating the embedded wallet: the server creates it instead of failing the sign-in. */
  createMissingWallet?: boolean;
}

export interface PrivySessionResolver {
  resolve(accessToken: string, chainId: number, options?: PrivySessionResolveOptions): Promise<{ identity: CanonicalPrivyIdentity; wallet: CanonicalWallet }>;
}

export type SyncedSessionProfile = FanProfile & { appUserId?: string };

export interface SessionSyncRepository {
  sync(
    identity: CanonicalPrivyIdentity,
    wallet: CanonicalWallet,
    preferredLocale: PreferredLocale,
    includeAppUserId?: boolean,
  ): Promise<SyncedSessionProfile>;
}

export async function syncAuthenticatedSession(input: {
  authorization: string;
  chainId: number;
  preferredLocale: PreferredLocale;
  resolver: PrivySessionResolver;
  repository: SessionSyncRepository;
  includeAppUserId?: boolean;
  createMissingWallet?: boolean;
}): Promise<SyncedSessionProfile> {
  const match = /^Bearer\s+(.+)$/i.exec(input.authorization.trim());
  if (!match?.[1]) throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Authentication is required");
  const resolved = input.createMissingWallet
    ? await input.resolver.resolve(match[1], input.chainId, { createMissingWallet: true })
    : await input.resolver.resolve(match[1], input.chainId);
  return input.includeAppUserId
    ? input.repository.sync(resolved.identity, resolved.wallet, input.preferredLocale, true)
    : input.repository.sync(resolved.identity, resolved.wallet, input.preferredLocale);
}
