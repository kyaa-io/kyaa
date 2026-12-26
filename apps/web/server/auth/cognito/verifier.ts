import "server-only";
import { createRemoteJWKSet, decodeJwt, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { AuthError } from "../../../features/auth/domain/auth-errors";

export const COGNITO_TOKEN_PREFIX = "kyaa-cognito:";
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export const cognitoDenied = () => new AuthError("AUTHENTICATION_REQUIRED", 401, "Authentication is required");
/** The signing keys could not be fetched (timeout, HTTP or network failure). The token itself was not judged, so this is never a 401. */
export class CognitoKeysUnavailable extends Error {
  constructor() { super("Authentication unavailable"); }
}
// Only a token that failed its own checks is a verdict. A key-set fetch problem is on our side or Cognito's.
function keysUnavailable(error: unknown): boolean {
  if (error instanceof errors.JWKSTimeout || error instanceof errors.JWKSInvalid) return true;
  if (error instanceof errors.JOSEError) return error.code === "ERR_JOSE_GENERIC";
  return true;
}
export type CognitoIdentity = { issuer: string; subject: string; email: string; tokenId: string; tokenIds?: string[]; provider?: { name: "google" | "apple" | "kakao"; issuer: string; subject: string } };
export function isCognitoToken(token: string): boolean {
  if (token.startsWith(COGNITO_TOKEN_PREFIX)) return true;
  try { return /^https:\/\/cognito-idp\.[a-z0-9-]+\.amazonaws\.com\//.test(String(decodeJwt(token).iss)); }
  catch { return false; }
}

function keySetFor(jwksUrl: string) {
  let keySet = keySets.get(jwksUrl);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(jwksUrl), { timeoutDuration: 5_000, cooldownDuration: 30_000, cacheMaxAge: 3_600_000 });
    keySets.set(jwksUrl, keySet);
  }
  return keySet;
}
/**
 * Makes sure the signing keys are cached before a one-time credential is spent. Verifying afterwards then reads the cache, so a key outage
 * is answered (503) while the credential is still unused. A fresh cache costs nothing; a stale one is fetched again.
 */
export async function ensureCognitoKeys(config: { issuer: string }): Promise<void> {
  const keySet = keySetFor(`${config.issuer}/.well-known/jwks.json`);
  if (keySet.fresh) return;
  try { await keySet.reload(); } catch { throw new CognitoKeysUnavailable(); }
}

export function createCognitoVerifier(config: { issuer: string; clientId: string }, key?: JWTVerifyGetKey) {
  const jwksUrl = `${config.issuer}/.well-known/jwks.json`;
  if (!key) keySetFor(jwksUrl);
  return async (token: string, use: "access" | "id" = "access", nonce?: string): Promise<CognitoIdentity> => {
    if (token.length > 16_384) throw cognitoDenied();
    const jwt = token.startsWith(COGNITO_TOKEN_PREFIX) ? token.slice(COGNITO_TOKEN_PREFIX.length) : token;
    let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
    try {
      ({ payload } = await jwtVerify(jwt, key ?? keySets.get(jwksUrl)!, {
        issuer: config.issuer, algorithms: ["RS256"], requiredClaims: ["exp", "iat", "sub", "token_use"],
        ...(use === "id" ? { audience: config.clientId } : {}),
      }));
    } catch (error) { throw keysUnavailable(error) ? new CognitoKeysUnavailable() : cognitoDenied(); }
    try {
      if (payload.token_use !== use || (use === "access" && payload.client_id !== config.clientId)
        || typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 256
        || (nonce !== undefined && payload.nonce !== nonce)) throw cognitoDenied();
      const email = typeof payload.email === "string" && payload.email_verified === true ? payload.email.trim().toLowerCase() : "";
      let provider: CognitoIdentity["provider"];
      if (use === "id" && payload.identities !== undefined) {
        const identities: unknown = typeof payload.identities === "string" ? JSON.parse(payload.identities) : payload.identities;
        if (!Array.isArray(identities) || identities.length < 1 || identities.length > 8) throw cognitoDenied();
        const primary = identities.filter((entry) => entry?.primary === true || entry?.primary === "true");
        const account = identities.length === 1 ? identities[0] : primary.length === 1 ? primary[0] : null;
        if (!account || typeof account.userId !== "string" || !account.userId || account.userId.length > 256) throw cognitoDenied();
        if (account.providerName === "Google") provider = { name: "google", issuer: "https://accounts.google.com", subject: account.userId };
        else if (account.providerName === "SignInWithApple") provider = { name: "apple", issuer: "https://appleid.apple.com", subject: account.userId };
        // Kakao Login through the pool's OIDC provider named "Kakao" (infrastructure/aws/platform/environment.json).
        else if (account.providerName === "Kakao") provider = { name: "kakao", issuer: "https://kauth.kakao.com", subject: account.userId };
        else throw cognitoDenied();
      }
      // origin_jti stays the same across refreshes of one sign-in; logout revokes it together with the jti.
      const tokenIds = [payload.origin_jti, payload.jti].filter((value): value is string => typeof value === "string" && value.length > 0 && value.length <= 256);
      return { issuer: config.issuer, subject: payload.sub, email, ...(provider ? { provider } : {}), tokenIds: [...new Set(tokenIds)], tokenId: typeof payload.origin_jti === "string" ? payload.origin_jti : typeof payload.jti === "string" ? payload.jti : `${payload.sub}:${payload.iat}` };
    } catch { throw cognitoDenied(); }
  };
}
