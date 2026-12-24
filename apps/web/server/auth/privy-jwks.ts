import "server-only";
import { createLocalJWKSet, errors, jwtVerify, type JSONWebKeySet, type JWTVerifyGetKey } from "jose";
import { AuthError } from "../../features/auth/domain/auth-errors";
import { FAN_SESSION_CLOCK_SKEW_MS } from "./fan-session-cookie";
import { measurePrivyCall } from "./privy-latency";
import { PrivyUnavailableError } from "./privy-unavailable";

// Privy access tokens are ES256 JWTs. We check them against the app's public keys held in this process, so a signed-in
// request does not wait on Privy. The key set is fetched once, refreshed hourly, and the last good set is kept when a refresh
// fails: an outage then rejects nothing that was valid before it started. An unknown key ID (Privy rotated keys) asks
// again at most once a minute.
const PRIVY_API = process.env.PRIVY_API_BASE_URL ?? "https://api.privy.io";
const REFRESH_AFTER_MS = 60 * 60_000;
const UNKNOWN_KID_COOLDOWN_MS = 60_000;
const FETCH_TIMEOUT_MS = 2_000;

export interface PrivyAccessClaims { app_id: string; user_id: string; session_id: string; iat: number }

/** The token itself is wrong (expired, forged, for another app, malformed). The caller must sign in again; this is never a server fault. */
export class PrivyTokenRejectedError extends AuthError {
  constructor(cause: unknown) {
    super("AUTHENTICATION_REQUIRED", 401, "The Privy access token is invalid or expired");
    this.cause = cause;
  }
}

// Same shape as a jose error, so the session diagnostics log one fixed code for either kind of rejection.
const claimProblem = (code: string) => Object.assign(new Error("Invalid Privy access token"), { code });

function isTokenVerdict(error: unknown): boolean {
  return error instanceof errors.JWTExpired || error instanceof errors.JWTClaimValidationFailed
    || error instanceof errors.JWSInvalid || error instanceof errors.JWTInvalid || error instanceof errors.JOSEAlgNotAllowed
    || error instanceof errors.JWSSignatureVerificationFailed || error instanceof errors.JWKSNoMatchingKey;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
interface KeyState { keys: JWTVerifyGetKey | null; fetchedAt: number; lastAttempt: number; lastFailed: boolean; inflight: Promise<void> | null }
const states = new Map<string, KeyState>();

async function refresh(appId: string, state: KeyState, fetcher: Fetcher, now: () => number): Promise<void> {
  if (state.inflight) return state.inflight;
  state.lastAttempt = now();
  const fetchKeys = async () => {
    const response = await fetcher(`${PRIVY_API}/v1/apps/${encodeURIComponent(appId)}/jwks.json`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new PrivyUnavailableError("Privy key set unavailable");
    const body = await response.json() as JSONWebKeySet;
    if (!Array.isArray(body?.keys) || body.keys.length === 0) throw new PrivyUnavailableError("Privy key set is empty");
    state.keys = createLocalJWKSet(body);
    state.fetchedAt = now();
    state.lastFailed = false;
  };
  // With no key set held yet (first request of a process) one more try is cheaper than failing the sign-in; a held set is kept on failure.
  state.inflight = measurePrivyCall("jwks", async () => {
    if (state.keys) return fetchKeys();
    try { await fetchKeys(); } catch { await fetchKeys(); }
  }).catch((error: unknown) => { state.lastFailed = true; if (!state.keys) throw error instanceof PrivyUnavailableError ? error : new PrivyUnavailableError("Privy key set unavailable", { cause: error }); })
    .finally(() => { state.inflight = null; });
  return state.inflight;
}

export function createPrivyTokenVerifier(appId: string, options: { fetcher?: Fetcher; now?: () => number } = {}) {
  const fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  const now = options.now ?? Date.now;
  const state = options.fetcher ? { keys: null, fetchedAt: 0, lastAttempt: 0, lastFailed: false, inflight: null } satisfies KeyState
    : states.get(appId) ?? (() => { const created: KeyState = { keys: null, fetchedAt: 0, lastAttempt: 0, lastFailed: false, inflight: null }; states.set(appId, created); return created; })();

  const resolveKey: JWTVerifyGetKey = async (header, token) => {
    if (!state.keys) await refresh(appId, state, fetcher, now);
    else if (now() - state.fetchedAt > REFRESH_AFTER_MS && now() - state.lastAttempt > UNKNOWN_KID_COOLDOWN_MS) void refresh(appId, state, fetcher, now).catch(() => undefined);
    try {
      return await state.keys!(header, token);
    } catch (error) {
      // An unknown key ID is a verdict on the token only while the held key set is current. If the last refresh failed,
      // Privy may have rotated keys that we could not fetch, so this is Privy's trouble, not a bad token.
      if (now() - state.lastAttempt <= UNKNOWN_KID_COOLDOWN_MS) {
        if (state.lastFailed && error instanceof errors.JWKSNoMatchingKey) throw new PrivyUnavailableError("Privy key set unavailable", { cause: error });
        throw error;
      }
      await refresh(appId, state, fetcher, now);
      try {
        return await state.keys!(header, token);
      } catch (retryError) {
        if (state.lastFailed && retryError instanceof errors.JWKSNoMatchingKey) throw new PrivyUnavailableError("Privy key set unavailable", { cause: retryError });
        throw retryError;
      }
    }
  };

  return async function verifyAccessToken(accessToken: string): Promise<PrivyAccessClaims> {
    let payload;
    try {
      ({ payload } = await jwtVerify(accessToken, resolveKey, { typ: "JWT", algorithms: ["ES256"], issuer: "privy.io", audience: appId }));
    } catch (error) {
      // A key fetch that failed is thrown by resolveKey as PrivyUnavailableError and passes through as a 503.
      throw isTokenVerdict(error) ? new PrivyTokenRejectedError(error) : error;
    }
    if (typeof payload.sub !== "string" || typeof payload.sid !== "string" || typeof payload.aud !== "string") throw new PrivyTokenRejectedError(claimProblem("ERR_PRIVY_TOKEN_CLAIMS"));
    if (!Number.isSafeInteger(payload.iat) || payload.iat! < 0 || payload.iat! * 1000 > now() + FAN_SESSION_CLOCK_SKEW_MS) throw new PrivyTokenRejectedError(claimProblem("ERR_PRIVY_TOKEN_ISSUED_AT"));
    return { app_id: payload.aud, user_id: payload.sub, session_id: payload.sid, iat: payload.iat! };
  };
}
