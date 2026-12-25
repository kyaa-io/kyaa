import "server-only";
import { loadServerEnv } from "../../config/env";
import { cognitoConfig } from "./config";
import { CognitoKeysUnavailable, createCognitoVerifier, cognitoDenied } from "./verifier";
import { PrivyUnavailableError } from "../privy-unavailable";
import { resolveKyaaMember } from "./kyaa-identity";

/** Cognito access token -> active kyaa member. Local JWT check (cached JWKS) and one DB read; no Privy call. */
export async function resolveCognitoAccess(token: string) {
  // Unreachable signing keys say nothing about the token: callers answer 503 (the client keeps its session) instead of a 401 that signs the fan out.
  const identity = await createCognitoVerifier(cognitoConfig())(token).catch((error: unknown) => {
    throw error instanceof CognitoKeysUnavailable ? new PrivyUnavailableError("Cognito key set unavailable", { cause: error }) : error;
  });
  const member = await resolveKyaaMember(identity, loadServerEnv().GIWA_CHAIN_ID);
  if (!member) throw cognitoDenied();
  return { identity, member };
}
