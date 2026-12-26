// Only a non-secret hint is readable here. The sealed credential stays in an HttpOnly cookie.
export const FAN_SESSION_BEARER = "kyaa-session";
const HINT_KEY = "kyaa:fan-session";
/** Same value as server/auth/fan-session-cookie.ts. Set by the server beside the sealed cookie and readable here; it carries no secret. */
export const FAN_SESSION_PRESENCE_COOKIE = "__Host-kyaa-fan-session-present";
/** True when the server's session cookie probably exists. Survives Safari's 7-day clearing of script-written storage, which the hint does not. */
export function fanSessionCookiePresent(): boolean {
  try { return document.cookie.split(";").some((part) => part.trim().startsWith(`${FAN_SESSION_PRESENCE_COOKIE}=`)); } catch { return false; }
}
export const RECHECK_AFTER_MS = 24 * 60 * 60_000;
/** Covers connecting, headers and reading the body. A request that outlives it is aborted, never left running. */
export const FAN_SESSION_REQUEST_TIMEOUT_MS = 10_000;
/** Body code of the 403 that says the account is gone or disabled. Same value as server/auth/fan-session-route.ts. */
export const FAN_ACCOUNT_UNAVAILABLE = "FAN_ACCOUNT_UNAVAILABLE";
interface Hint { pid: string; exp: number; at: number }
export function readFanSessionHint(now = Date.now()): Hint | null {
  try {
    const value = JSON.parse(localStorage.getItem(HINT_KEY) ?? "null") as Partial<Hint> | null;
    return value && typeof value.pid === "string" && typeof value.exp === "number" && typeof value.at === "number" && value.exp > now ? value as Hint : null;
  } catch { return null; }
}
/** Counts every change of the hint, so an answer to a request sent before a change can be told from one sent after it. */
let hintEpoch = 0;
function writeHint(hint: Hint | null) {
  hintEpoch += 1;
  try {
    if (hint) localStorage.setItem(HINT_KEY, JSON.stringify(hint));
    else localStorage.removeItem(HINT_KEY);
    window.dispatchEvent(new Event("kyaa:fan-session-changed"));
  } catch { /* Storage denial leaves the existing Privy request path available. */ }
}
let generation = 0;
let activePid: string | null = null;
/** The server said this account is unavailable. No more exchanges for it until the person signs out or another account signs in. */
let unavailablePid: string | null = null;
let pendingFetch: { operation: Promise<unknown>; abort: () => void } | null = null;
let running: Promise<void> | null = null;
/** What the server last said about this Privy user's account when asked with the Privy token. `missing`: it has no account row yet (new member). */
let accountAnswer: { pid: string; missing: boolean } | null = null;
/** The Privy user whose account wait ran out once: later calls go on at once instead of waiting again. */
let accountWaitGaveUp: string | null = null;
const ACCOUNT_ANSWERED_EVENT = "kyaa:fan-account-answered";
async function exchange(token: string, pid: string, ownerGeneration: number, preserveHintOnUnauthorized = false): Promise<boolean> {
  if (generation !== ownerGeneration) return false;
  let missing = false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FAN_SESSION_REQUEST_TIMEOUT_MS);
  const operation = (async () => {
    const response = await fetch("/api/auth/fan-session", { method: "POST", headers: { authorization: `Bearer ${token}` }, cache: "no-store", credentials: "same-origin", signal: controller.signal });
    if (generation !== ownerGeneration) return false;
    if (response.ok) {
      const body = await response.json() as { reason?: string; session?: boolean; exp?: number; authenticatedAt?: number };
      if (generation !== ownerGeneration) return false;
      if (body.session && typeof body.exp === "number" && typeof body.authenticatedAt === "number") {
        writeHint({ pid, exp: body.exp, at: body.authenticatedAt });
        return true;
      }
      writeHint(null);
      if (body.session === false && body.reason === "account_missing" && token !== FAN_SESSION_BEARER) {
        missing = true;
        window.dispatchEvent(new CustomEvent("kyaa:fan-account-missing", { detail: pid }));
      }
    } else if (response.status === 401 || response.status === 403) {
      const body = await response.json().catch(() => null) as { error?: { code?: string } } | null;
      // A body that stalled or was aborted says nothing about the verdict, so the hint stays.
      if (controller.signal.aborted || generation !== ownerGeneration) return false;
      if (response.status === 403 && body?.error?.code === FAN_ACCOUNT_UNAVAILABLE) {
        unavailablePid = pid;
        writeHint(null);
        window.dispatchEvent(new Event("kyaa:fan-account-unavailable"));
        return false;
      }
      if (body?.error?.code !== "PRIVY_PROOF_REQUIRED" && !(response.status === 401 && preserveHintOnUnauthorized)) writeHint(null);
    }
    return false;
  })();
  const entry = { operation, abort: () => controller.abort() };
  pendingFetch = entry;
  try { return await operation; } finally {
    clearTimeout(timer);
    if (pendingFetch === entry) pendingFetch = null;
    if (token !== FAN_SESSION_BEARER && generation === ownerGeneration) {
      accountAnswer = { pid, missing };
      window.dispatchEvent(new Event(ACCOUNT_ANSWERED_EVENT));
    }
  }
}
/**
 * How long a protected call waits for a new member's account row. Shorter than the 5 s a public read gives its token
 * (AUTH_TOKEN_DEADLINE_MS), so a read that also serves guests never fails because of this wait.
 */
export const FAN_ACCOUNT_WAIT_MS = 4_500;
/**
 * Protected calls of a Privy sign-in that has no server session yet wait here before they send: a new member's account row is made by the
 * sign-in synchronization, and until it exists the server refuses the token with 403 (user_missing). Waits only while the server has said
 * the account is missing, or has not answered the first exchange yet; returns at once for a member with a session, an unavailable
 * account, or a server that answered anything else (privileged account, session issue switched off, failed request). Ends after
 * `maxWaitMs` once per Privy user, and the call then goes on exactly as before.
 */
export function resetFanAccountWaitForTest(): void { accountAnswer = null; accountWaitGaveUp = null; }
export function waitForFanAccount(pid: string, maxWaitMs = FAN_ACCOUNT_WAIT_MS): Promise<void> {
  const settled = () => readFanSessionHint()?.pid === pid || unavailablePid === pid || accountWaitGaveUp === pid
    || (accountAnswer?.pid === pid && !accountAnswer.missing);
  if (settled()) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener("kyaa:fan-session-changed", check);
      window.removeEventListener(ACCOUNT_ANSWERED_EVENT, check);
      resolve();
    };
    const check = () => { if (settled()) finish(); };
    const timer = setTimeout(() => { accountWaitGaveUp = pid; finish(); }, maxWaitMs);
    window.addEventListener("kyaa:fan-session-changed", check);
    window.addEventListener(ACCOUNT_ANSWERED_EVENT, check);
  });
}
/** Runs once per page entry. Cookie renewal never waits for Privy. Daily proof refresh runs afterwards. */
export function renewFanSession(getPrivyToken: () => Promise<string | null>, pid: string): Promise<void> {
  if (unavailablePid === pid) return Promise.resolve();
  if (activePid !== pid) { cancelFanSessionMaintenance(); activePid = pid; }
  if (running) return running;
  const ownerGeneration = generation;
  const previousFetch = pendingFetch?.operation;
  const operation = (async () => {
    await previousFetch?.catch(() => undefined);
    if (generation !== ownerGeneration) return;
    const hint = readFanSessionHint();
    if (hint?.pid === pid) {
      await exchange(FAN_SESSION_BEARER, pid, ownerGeneration);
      if (unavailablePid === pid) return;
      if (readFanSessionHint()?.pid === pid && Date.now() - hint.at < RECHECK_AFTER_MS) return;
    }
    if (generation !== ownerGeneration) return;
    const token = await getPrivyToken();
    if (token && token !== FAN_SESSION_BEARER && !token.startsWith("kyaa-email:")) await exchange(token, pid, ownerGeneration, readFanSessionHint()?.pid === pid);
  })().catch(() => undefined).finally(() => { if (running === operation) running = null; });
  running = operation;
  return operation;
}
let restoration: Promise<string | null> | null = null;
/**
 * The page lost Privy's own sign-in (its refresh token ran out, or Safari cleared its storage) while the server's cookie is still good.
 * Asks the server whom the cookie belongs to, once per page load, and writes the hint so the person stays signed in. Null: nobody to restore.
 */
export function restoreFanSession(): Promise<string | null> {
  restoration ??= (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FAN_SESSION_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch("/api/auth/fan-session", { method: "POST", headers: { authorization: `Bearer ${FAN_SESSION_BEARER}` }, cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if (response.ok) {
        const body = await response.json() as { session?: boolean; exp?: number; authenticatedAt?: number; pid?: string };
        if (body.session && typeof body.pid === "string" && typeof body.exp === "number" && typeof body.authenticatedAt === "number") {
          writeHint({ pid: body.pid, exp: body.exp, at: body.authenticatedAt });
          return body.pid;
        }
      }
      return null;
    } catch { return null; }
    finally { clearTimeout(timer); }
  })();
  return restoration;
}

export function cancelFanSessionMaintenance(): void {
  generation += 1;
  activePid = null;
  running = null;
  recovering = null;
}

/** At most one recovery per minute: a server that keeps refusing a fresh cookie must not turn into a loop of Privy exchanges. */
export const FAN_SESSION_RECOVERY_COOLDOWN_MS = 60_000;
let recoveryContext: { getPrivyToken: () => Promise<string | null>; pid: string } | null = null;
let recovering: Promise<void> | null = null;
let lastRecoveryAt = -Infinity;
/** The cookie died under a live tab (signed out on another device, cleared, key replaced): drop the hint and get a new cookie from Privy. */
function recoverFanSession(triggerEpoch: number): Promise<void> {
  if (recovering) return recovering;
  const context = recoveryContext;
  if (!context || Date.now() - lastRecoveryAt < FAN_SESSION_RECOVERY_COOLDOWN_MS) return Promise.resolve();
  lastRecoveryAt = Date.now();
  const ownerGeneration = generation;
  const operation = (async () => {
    await running?.catch(() => undefined);
    // A renewal or sign-out finished meanwhile: the 401 belongs to a cookie that is already replaced or gone.
    if (generation !== ownerGeneration || activePid !== context.pid || hintEpoch !== triggerEpoch) return;
    writeHint(null);
    await renewFanSession(context.getPrivyToken, context.pid);
  })().catch(() => undefined).finally(() => { if (recovering === operation) recovering = null; });
  recovering = operation;
  return operation;
}
const isFanSessionRoute = (input: RequestInfo | URL) => {
  try { return new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href).pathname === "/api/auth/fan-session"; } catch { return false; }
};
const sentTheSentinel = (input: RequestInfo | URL, init?: RequestInit) => {
  try { return new Headers(init?.headers ?? (typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined)).get("authorization") === `Bearer ${FAN_SESSION_BEARER}`; } catch { return false; }
};
/** A call to a protected route of this site that carries a Privy token (not the cookie marker, not the email token). The sign-in routes are left out: they are what makes the account. */
const sentAPrivyTokenToAProtectedRoute = (input: RequestInfo | URL, init?: RequestInit) => {
  try {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/") || url.pathname.startsWith("/api/auth/")) return false;
    const header = new Headers(init?.headers ?? (typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined)).get("authorization") ?? "";
    const token = /^Bearer[ \t]+(\S+)$/i.exec(header.trim())?.[1];
    return token !== undefined && token !== FAN_SESSION_BEARER && !token.startsWith("kyaa-email:");
  } catch { return false; }
};
let restoreFetch: (() => void) | null = null;
/**
 * The one place that notices a dead cookie. Every protected call goes through fetch, so a 401 to a request that carried the sentinel is seen
 * here instead of in each screen. The failed request is returned unchanged; later requests use Privy until the new cookie arrives.
 */
export function watchFanSessionLoss(getPrivyToken: () => Promise<string | null>, pid: string): () => void {
  recoveryContext = { getPrivyToken, pid };
  if (!restoreFetch) {
    const original = window.fetch;
    const watched: typeof fetch = async (input, init) => {
      // A new member's account row does not exist until the sign-in synchronization ends: hold the call (bounded) instead of sending it into a 403.
      if (recoveryContext && sentAPrivyTokenToAProtectedRoute(input, init)) await waitForFanAccount(recoveryContext.pid);
      const epoch = hintEpoch;
      const sentinel = sentTheSentinel(input, init);
      const response = await original.call(window, input, init);
      if (sentinel && response.status === 401 && !isFanSessionRoute(input)) void recoverFanSession(epoch);
      return response;
    };
    window.fetch = watched;
    restoreFetch = () => { if (window.fetch === watched) window.fetch = original; restoreFetch = null; };
  }
  return () => { recoveryContext = null; restoreFetch?.(); };
}

/** Abort any renewal and wait until it has settled, so no cookie response can arrive after the delete. Both requests are time-limited. */
export async function clearFanSession(): Promise<void> {
  const previousHint = readFanSessionHint();
  const previousUnavailable = unavailablePid;
  restoration = null;
  unavailablePid = null;
  accountAnswer = null;
  accountWaitGaveUp = null;
  cancelFanSessionMaintenance();
  writeHint(null);
  const inflight = pendingFetch;
  inflight?.abort();
  await inflight?.operation.catch(() => undefined);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FAN_SESSION_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch("/api/auth/fan-session", { method: "DELETE", cache: "no-store", credentials: "same-origin", keepalive: true, signal: controller.signal });
    if (!response.ok) throw new Error("Session sign-out failed");
  } catch (error) { writeHint(previousHint); unavailablePid = previousUnavailable; throw error; }
  finally { clearTimeout(timer); }
}
