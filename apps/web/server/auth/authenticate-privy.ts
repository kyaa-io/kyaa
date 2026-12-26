import { AuthError } from "../../features/auth/domain/auth-errors";
import { recordAuthDeniedReasonFromError } from "../observability/auth-denied-reason";
import { PrivyUnavailableError } from "./privy-unavailable";
import {
  mapPrivyIdentity,
  type CanonicalPrivyIdentity,
  type PrivyIdentityInput,
} from "../../features/auth/domain/identity";

/**
 * Port implemented by the server-only @privy-io/node adapter. The adapter must
 * call verifyAccessToken and resolve an allowed verified email for its user_id.
 */
export interface PrivyAccessVerifier {
  verify(accessToken: string): Promise<PrivyIdentityInput>;
}

export async function authenticatePrivyAccessToken(
  accessToken: string,
  verifier: PrivyAccessVerifier,
): Promise<CanonicalPrivyIdentity> {
  const token = accessToken.trim();
  if (!token || token.startsWith("kyaa-email:")) {
    throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Authentication is required");
  }

  try {
    return mapPrivyIdentity(await verifier.verify(token));
  } catch (error) {
    // Privy being down says nothing about the token: the caller answers 503 and keeps the session.
    if (error instanceof PrivyUnavailableError) throw error;
    if (error instanceof AuthError && error.status !== 401) {
      recordAuthDeniedReasonFromError(error);
      throw error;
    }
    throw new AuthError(
      "AUTHENTICATION_REQUIRED",
      401,
      "The Privy access token is invalid or expired",
    );
  }
}
