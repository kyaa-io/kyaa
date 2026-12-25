import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { decodeJwt } from "jose";
import { z } from "zod";
import { AuthError } from "../../../features/auth/domain/auth-errors";
import { preferredLocaleSchema } from "../../../features/profile/domain/preferred-locale";
import { identityDatabase, type IdentityRpc } from "./identity-repository";
import type { CognitoConfig } from "./config";
import { CognitoKeysUnavailable, createCognitoVerifier, cognitoDenied } from "./verifier";

export const SESSION_COOKIE = "__Host-kyaa-cognito";
export const FLOW_COOKIE = "__Host-kyaa-cognito-flow";
// Bounded by the Cognito refresh token validity (30 days, infrastructure/aws/platform/environment.json).
export const SESSION_LIFETIME_MS = 30 * 86400_000;
export const opaque = () => randomBytes(32).toString("base64url");
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const challenge = (value: string) => createHash("sha256").update(value).digest("base64url");
export function seal(value: unknown, secret: string): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", Buffer.from(secret, "base64"), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}
export function unseal(value: string, secret: string): unknown {
  const bytes = Buffer.from(value, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", Buffer.from(secret, "base64"), bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
}
export const sessionSchema = z.object({ accessToken: z.string().max(16_384), idToken: z.string().max(16_384), refreshToken: z.string().max(16_384), subject: z.string(), expiresAt: z.number(), sessionExpiresAt: z.number(), preferredLocale: preferredLocaleSchema.optional(),
  enrollment: z.object({ mode: z.enum(["new", "recovery", "blocked"]), provider: z.enum(["google", "apple"]).optional(), expectedPrivyUserId: z.string().optional(), permit: z.string().optional() }).optional(),
  linkProof: z.object({ privyUserId: z.string(), walletAddress: z.string(), chainId: z.number(), expiresAt: z.number() }).optional() });
export type BrowserSession = z.infer<typeof sessionSchema>;
export function cookie(name: string, value: string, age: number): string {
  return `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
}
export function readCookie(request: Request, name: string): string | null {
  const matches = (request.headers.get("cookie") ?? "").split(";").map(v => v.trim()).filter(v => v.startsWith(`${name}=`));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(name.length + 1);
  return value.length <= 4096 && /^[A-Za-z0-9_-]+$/.test(value) ? value : null;
}
export async function rpc(db: IdentityRpc, name: string, args: Record<string, unknown>) {
  const result = await db.rpc(name, args);
  if (result.error) throw new Error("Authentication storage unavailable");
  return result.data;
}
export async function writeSession(key: string, value: BrowserSession, config: CognitoConfig, db = identityDatabase()) {
  await rpc(db, "write_cognito_browser_session", { p_token_hash: digest(key), p_encrypted_session: seal(value, config.cookieSecret), p_expires_at: new Date(value.sessionExpiresAt).toISOString() });
}
export async function revokeSession(key: string, config: CognitoConfig, db = identityDatabase()) {
  const encrypted = await rpc(db, "read_cognito_browser_session", { p_token_hash: digest(key) });
  if (typeof encrypted !== "string") return;
  const session = sessionSchema.parse(unseal(encrypted, config.cookieSecret));
  // Access tokens stay signature-valid until expiry; record their family first so a Bearer issued before logout gets 401.
  const claims = decodeJwt(session.accessToken);
  const tokenIds = [...new Set([claims.origin_jti, claims.jti].filter((value): value is string => typeof value === "string" && value.length > 0))];
  if (tokenIds.length === 0) throw new Error("Token revocation unavailable");
  await rpc(db, "logout_cognito_browser_session", {
    p_token_hash: digest(key), p_token_ids: tokenIds, p_client_id: config.clientId,
    p_encrypted_refresh_token: seal(session.refreshToken, config.cookieSecret),
    p_expires_at: new Date(Math.max(session.sessionExpiresAt, Date.now() + 86_400_000)).toISOString(),
  });
}
// Run after the logout response, or through the authenticated retry endpoint. Never log credentials.
export async function retryRemoteRevocations(config: CognitoConfig, db = identityDatabase()) {
  const rows = z.array(z.object({ token_hash: z.string(), encrypted_refresh_token: z.string() })).parse(
    await rpc(db, "pending_cognito_remote_revocations", { p_client_id: config.clientId }));
  let pending = 0;
  for (const row of rows) {
    let error: string | null = null;
    try {
      const token = z.string().min(1).max(16_384).parse(unseal(row.encrypted_refresh_token, config.cookieSecret));
      const response = await fetch(new URL("/oauth2/revoke", config.domain), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: config.clientId, token }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) });
      if (!response.ok) error = `http_${response.status}`;
    } catch { error = "unavailable"; }
    await rpc(db, "finish_cognito_remote_revocation", { p_token_hash: row.token_hash, p_error: error });
    if (error) pending++;
  }
  return { attempted: rows.length, pending };
}

export class CognitoTokenUnavailable extends Error {
  constructor() { super("Authentication unavailable"); }
}

export async function tokenRequest(config: CognitoConfig, parameters: URLSearchParams, fetcher = fetch) {
  let response: Response;
  try { response = await fetcher(new URL("/oauth2/token", config.domain), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: parameters, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000) }); }
  catch { throw new CognitoTokenUnavailable(); }
  if (!response.ok) {
    // Only an explicit invalid grant proves this credential cannot be retried.
    const body = await response.json().catch(() => null);
    if (response.status === 400 && body?.error === "invalid_grant") throw cognitoDenied();
    throw new CognitoTokenUnavailable();
  }
  try { return z.object({ access_token: z.string().max(16_384), id_token: z.string().max(16_384), refresh_token: z.string().max(16_384).optional(), expires_in: z.number().int().positive().max(86400) }).parse(await response.json()); }
  catch { throw new CognitoTokenUnavailable(); }
}
// Requests that find the same session expired at the same moment (one page, several tabs) share one refresh instead of
// each calling Cognito and rewriting the row. Per server process; the entry lives only while the refresh runs.
const refreshing = new Map<string, Promise<BrowserSession>>();
function refreshOnce(key: string, session: BrowserSession, config: CognitoConfig, db: IdentityRpc): Promise<BrowserSession> {
  const tokenHash = digest(key);
  let running = refreshing.get(tokenHash);
  if (!running) {
    running = refreshSession(key, session, config, db).finally(() => refreshing.delete(tokenHash));
    refreshing.set(tokenHash, running);
  }
  // Each caller owns its copy: callers may change the session they get back.
  return running.then(value => structuredClone(value));
}
async function refreshSession(key: string, session: BrowserSession, config: CognitoConfig, db: IdentityRpc): Promise<BrowserSession> {
  const stages = { tokenMs: 0, verifyMs: 0, writeMs: 0 };
  const started = performance.now();
  let outcome = "ok";
  try {
    let mark = performance.now();
    const tokens = await tokenRequest(config, new URLSearchParams({ grant_type: "refresh_token", client_id: config.clientId, refresh_token: session.refreshToken })).catch(async error => {
      if (error instanceof AuthError && error.status === 401) await revokeSession(key, config, db);
      throw error;
    });
    stages.tokenMs = Math.round(performance.now() - mark); mark = performance.now();
    const verify = createCognitoVerifier(config);
    const [access, id] = await Promise.all([verify(tokens.access_token), verify(tokens.id_token, "id")]);
    if (access.subject !== session.subject || id.subject !== session.subject) throw cognitoDenied();
    stages.verifyMs = Math.round(performance.now() - mark); mark = performance.now();
    const refreshed: BrowserSession = { ...session, accessToken: tokens.access_token, idToken: tokens.id_token,
      refreshToken: tokens.refresh_token ?? session.refreshToken, expiresAt: Date.now() + tokens.expires_in * 1000 };
    await writeSession(key, refreshed, config, db);
    stages.writeMs = Math.round(performance.now() - mark);
    return refreshed;
  } catch (error) {
    outcome = error instanceof AuthError ? `denied_${error.status}` : error instanceof CognitoTokenUnavailable ? "token_unavailable" : error instanceof CognitoKeysUnavailable ? "keys_unavailable" : "error";
    throw error;
  } finally {
    // Stage times only: no token, cookie or member value is logged.
    console.info(JSON.stringify({ event: "cognito_refresh", outcome, totalMs: Math.round(performance.now() - started), ...stages }));
  }
}
export async function readSession(request: Request, config: CognitoConfig, db = identityDatabase()): Promise<{ key: string; session: BrowserSession }> {
  const key = readCookie(request, SESSION_COOKIE);
  if (!key || key.length !== 43) throw cognitoDenied();
  const encrypted = await rpc(db, "read_cognito_browser_session", { p_token_hash: digest(key) });
  if (typeof encrypted !== "string") throw cognitoDenied();
  const session = sessionSchema.parse(unseal(encrypted, config.cookieSecret));
  if (session.sessionExpiresAt <= Date.now()) throw cognitoDenied();
  if (session.expiresAt <= Date.now() + 60_000) return { key, session: await refreshOnce(key, session, config, db) };
  return { key, session };
}
/** The access token of the request's session as it is, for a server-drawn page. It never refreshes, writes or revokes:
 * a token that is expired or about to expire is null, and the browser's own session read renews it. */
export async function peekSession(request: Request, config: CognitoConfig, db = identityDatabase()): Promise<BrowserSession | null> {
  const key = readCookie(request, SESSION_COOKIE);
  if (!key || key.length !== 43) return null;
  const encrypted = await rpc(db, "read_cognito_browser_session", { p_token_hash: digest(key) });
  if (typeof encrypted !== "string") return null;
  const session = sessionSchema.parse(unseal(encrypted, config.cookieSecret));
  return session.sessionExpiresAt <= Date.now() || session.expiresAt <= Date.now() + 60_000 ? null : session;
}
export function requireOrigin(request: Request, config: CognitoConfig): void {
  if (request.headers.get("origin") !== config.origin || request.headers.get("sec-fetch-site") === "cross-site") throw cognitoDenied();
}
export const authHeaders = () => new Headers({ "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" });

export async function boundedAuthJson(request:Request,maximum=2048):Promise<unknown>{
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")throw cognitoDenied();
  const reader=request.body?.getReader();if(!reader)throw cognitoDenied();
  const chunks:Uint8Array[]=[];let size=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maximum){await reader.cancel();throw cognitoDenied();}chunks.push(value);}
  }finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
