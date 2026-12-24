import { AuthError } from "../../features/auth/domain/auth-errors";
import type { CanonicalPrivyIdentity, CanonicalWallet } from "../../features/auth/domain/identity";
import type { FanProfile } from "../../features/profile/domain/profile";
import type { PreferredLocale } from "../../features/profile/domain/preferred-locale";

export interface PrivySessionResolveOptions {
  /** The browser gave up creating the embedded wallet: the server creates it instead of failing the sign-in. */
  createMissingWallet?: boolean;
  /** The member row comes first: when Privy does not show the embedded wallet on the first lookup, resolve with `wallet: null` instead of waiting for it. */
  deferWallet?: boolean;
}

export interface PrivySessionResolver {
  resolve(accessToken: string, chainId: number, options?: PrivySessionResolveOptions): Promise<{ identity: CanonicalPrivyIdentity; wallet: CanonicalWallet | null }>;
}

/** A member whose wallet is not linked yet: only the chain is known. */
export interface PendingWallet {
  chainId: number;
  address: null;
}

export type SyncedSessionProfile = FanProfile & { appUserId?: string; walletPending?: true };

export interface SessionSyncRepository {
  sync(
    identity: CanonicalPrivyIdentity,
    wallet: CanonicalWallet | PendingWallet,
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
  deferWallet?: boolean;
}): Promise<SyncedSessionProfile> {
  const match = /^Bearer\s+(.+)$/i.exec(input.authorization.trim());
  if (!match?.[1]) throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Authentication is required");
  const options = {
    ...(input.createMissingWallet ? { createMissingWallet: true } : {}),
    ...(input.deferWallet ? { deferWallet: true } : {}),
  };
  const resolved = Object.keys(options).length
    ? await input.resolver.resolve(match[1], input.chainId, options)
    : await input.resolver.resolve(match[1], input.chainId);
  const wallet = resolved.wallet ?? { chainId: input.chainId, address: null };
  const synced = input.includeAppUserId
    ? await input.repository.sync(resolved.identity, wallet, input.preferredLocale, true)
    : await input.repository.sync(resolved.identity, wallet, input.preferredLocale);
  return resolved.wallet ? synced : { ...synced, walletPending: true };
}
