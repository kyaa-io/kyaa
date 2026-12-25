"use client";

import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { usePrivyBridge } from "@/features/auth/client/privy-bridge";
import { rememberSession } from "@/features/auth/client/session-hint";
import { purgeVideoBlobs } from "@/features/content-safety/ui/video-blob-cache";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { readAuthIntent } from "./auth-intent";
import { useAvatarSessionReady, useAvatarSessionReset } from "./avatar-session-bridge";
import { appendLoginContext, sanitizeAuthIntentId, sanitizeEntity, sanitizeIntent, sanitizeLocale, sanitizeReturnTo, type LoginContext } from "./login-intent";
import { withLocalePath } from "./locale-path";
import { toContentLocale } from "../i18n/locales";
import { signupFunnelTracker } from "../features/analytics/client/signup-funnel-tracker";
import { signupStageSchema, type SignupReason, type WalletDiagnostic } from "../features/analytics/domain/signup-funnel-event";
import { SESSION_WALLET_DEFER_HEADER } from "../features/auth/domain/session-wallet-defer";
import { RequestTimeoutError, reportRecoveryFailure, withOperationDeadline, withRequestDeadline } from "../features/reliability/client/request-deadline";
import { getSessionStorage } from "../features/reliability/client/session-storage";

export const permanentSignupErrors = ["ACCOUNT_UNAVAILABLE", "IDENTITY_LINK_CONFLICT", "WALLET_ALREADY_LINKED", "WALLET_RELINK_REQUIRES_REVIEW"];
export const VERIFIED_EMAIL_REQUIRED = "VERIFIED_EMAIL_REQUIRED";
export const APPLE_REAUTHENTICATION_REQUIRED = "APPLE_REAUTHENTICATION_REQUIRED";
export const SESSION_SYNCHRONIZATION_TIMEOUT = "SESSION_SYNCHRONIZATION_TIMEOUT";
export const SESSION_SYNCHRONIZATION_FAILED = "SESSION_SYNCHRONIZATION_FAILED";
/** Refusals that ask one more thing of the fan. LoginStepGate shows them over any address; nothing navigates for them. */
export function isLoginStepError(error: string | null): boolean {
  return error === VERIFIED_EMAIL_REQUIRED || error === APPLE_REAUTHENTICATION_REQUIRED;
}
const SDK_OPERATION_TIMEOUT_MS = 30_000;
const WALLET_RECONCILIATION_TIMEOUT_MS = 5_000;
/** The session answered before the server saw the wallet: the same sync without the header waits for it and links it. The sign-in does not wait on this. */
async function linkWalletInBackground(token: string, locale: string, createMissingWallet: boolean): Promise<void> {
  try {
    const response = await withRequestDeadline((signal) => fetch("/api/auth/session", {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ locale, ...(createMissingWallet ? { createMissingWallet: true } : {}) }), cache: "no-store", signal,
    }), { timeoutMs: SDK_OPERATION_TIMEOUT_MS });
    if (!response.ok) reportRecoveryFailure("login.wallet_link", new Error(`wallet link ${response.status}`));
  } catch (error) {
    reportRecoveryFailure("login.wallet_link", error);
  }
}
// Privy itself waits up to 30 s for its wallet frame before it starts creating (SDK 3.35.1), so a shorter deadline gave up
// on wallets that were about to arrive. One browser try; after it the server creates the wallet (createMissingWallet).
export const WALLET_CREATION_TIMEOUT_MS = 45_000;
// A browser wallet creation that never ended in this tab. If the frame was not ready in time, Privy opens its own
// "Creating your wallet" window that never finishes and cannot be closed (privy-io/examples#152); only a new page removes
// it, and the new page must not start that creation again.
const WALLET_GAVE_UP_KEY = "byus.wallet.gave-up.v1";
function walletGaveUp(ownerId: string): boolean {
  try { return window.sessionStorage.getItem(WALLET_GAVE_UP_KEY) === ownerId; } catch { return false; }
}
function forgetWalletGaveUp(): void {
  try { window.sessionStorage.removeItem(WALLET_GAVE_UP_KEY); } catch { /* nothing was remembered */ }
}
/** False when the tab cannot remember it: then no reload, so a reload can never repeat forever. */
function rememberWalletGaveUp(ownerId: string): boolean {
  try { window.sessionStorage.setItem(WALLET_GAVE_UP_KEY, ownerId); } catch { /* checked below */ }
  return walletGaveUp(ownerId);
}
// A sign-in SDK that is only slow (its user, wallet or token arrives after the deadline) is waited for again
// instead of ending the sign-in: the exchange resumes by itself, and only a real failure shows the retry link.
export const SDK_WAIT_ROUNDS = 4;

class StaleLoginIdentityError extends Error {
  constructor() { super("Login identity changed"); this.name = "StaleLoginIdentityError"; }
}

export interface ByUsSessionSnapshot { ready: boolean; pending: boolean; ownerId: string | null; generation: number; destination: string | null; }
export interface SessionTransitionInput extends LoginContext { ownerId: string; }
export interface ByUsSessionContextValue extends ByUsSessionSnapshot {
  error: string | null;
  recoveryPath: string | null;
  reauthenticationProviders: Array<"google" | "apple">;
  beginTransition(input: SessionTransitionInput): boolean;
  retryTransition(): Promise<void>;
  resetTransition(): void;
}

const DEFAULT_SESSION: ByUsSessionContextValue = {
  ready: true, pending: false, ownerId: null, generation: 0, destination: null, error: null, recoveryPath: null, reauthenticationProviders: [],
  beginTransition: () => false, retryTransition: async () => {}, resetTransition: () => {},
};
const ByUsSessionContext = createContext<ByUsSessionContextValue>(DEFAULT_SESSION);
export function useByUsSession(): ByUsSessionContextValue { return useContext(ByUsSessionContext); }

type ActiveTransition = SessionTransitionInput & {
  generation: number;
  provisionalDestination: string;
  loginPath: string;
  seenSdkOwner: boolean;
  sourceLocation: string | null;
};

function browserLocation(): string | null {
  if (typeof window === "undefined") return null;
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function isLoginLocation(location: string): boolean {
  return new URL(location, "https://byus.local").pathname.endsWith("/login");
}

function normalizedInput(input: SessionTransitionInput): Omit<ActiveTransition, "generation" | "seenSdkOwner"> {
  const locale = sanitizeLocale(input.locale);
  const returnTo = withLocalePath(sanitizeReturnTo(input.returnTo), locale);
  const intent = sanitizeIntent(input.intent);
  const entity = sanitizeEntity(input.entity);
  const authIntent = sanitizeAuthIntentId(input.authIntent);
  const returnPathname = new URL(returnTo, "https://byus.local").pathname;
  const safeReturnTo = returnPathname === "/onboarding/profile" ? `/?locale=${locale}` : returnTo;
  return {
    ownerId: input.ownerId, returnTo, locale, intent, entity, authIntent,
    provisionalDestination: safeReturnTo,
    loginPath: appendLoginContext("/login", { returnTo, locale, intent, entity, authIntent }),
    sourceLocation: browserLocation(),
  };
}

export function ByUsSessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { ready: sdkReady, authenticated, user, getAccessToken: legacyGetAccessToken, getPrivyAccessToken } = useByUsAuth();
  // Privy mode only (AUTH_PROVIDER=privy): the browser confirms the Privy user and its embedded wallet before the token.
  const getAccessToken = getPrivyAccessToken ?? legacyGetAccessToken;
  const privy = usePrivyBridge();
  const refreshUser = privy?.refreshUser, createWallet = privy?.createWallet;
  const markAvatarSessionReady = useAvatarSessionReady();
  const resetAvatarSession = useAvatarSessionReset();
  const [snapshot, setSnapshot] = useState<ByUsSessionSnapshot>(DEFAULT_SESSION);
  useEffect(() => { if (sdkReady) rememberSession(authenticated); }, [sdkReady, authenticated]);
  // Downloaded private video blobs belong to one owner and one session generation: none survives a change of either or a sign-out.
  useEffect(() => { purgeVideoBlobs(); }, [authenticated, snapshot.ownerId, snapshot.generation]);
  const [error, setError] = useState<string | null>(null);
  const [recoveryPath, setRecoveryPath] = useState<string | null>(null);
  const [reauthenticationProviders, setReauthenticationProviders] = useState<Array<"google" | "apple">>([]);
  const activeRef = useRef<ActiveTransition | null>(null);
  const synchronizationRef = useRef<{ ownerId: string; generation: number; promise: Promise<void> } | null>(null);
  const generationRef = useRef(0);
  const previousSdkOwnerRef = useRef<string | null>(null);
  const walletCreationsRef = useRef(new Map<string, Promise<unknown>>());
  // True once this page left a browser wallet creation hanging, possibly behind Privy's unclosable window.
  const walletHungRef = useRef(false);
  const requestControllerRef = useRef<AbortController | null>(null);
  const sdkOwnerId = sdkReady && authenticated ? user?.id ?? null : null;
  const latestSdkOwnerRef = useRef(sdkOwnerId);
  const sdkWaitsRef = useRef(0);
  const resumeRef = useRef<(generation: number) => void>(() => {});

  useLayoutEffect(() => {
    latestSdkOwnerRef.current = sdkOwnerId;
    const active = activeRef.current;
    if (active && sdkOwnerId === active.ownerId) active.seenSdkOwner = true;
  }, [sdkOwnerId]);

  useEffect(() => {
    const recover = (event: Event) => {
      const owner = (event as CustomEvent<string>).detail;
      if (!owner || owner !== latestSdkOwnerRef.current || synchronizationRef.current || /^\/login\/?$/.test(window.location.pathname)) return;
      const key = `kyaa:signup-recovery:${owner}`;
      try {
        const storage = getSessionStorage();
        if (!storage || storage.getItem(key)) return;
        storage.setItem(key, "1");
      } catch { return; }
      const params = new URLSearchParams({ returnTo: browserLocation()! });
      const locale = new URLSearchParams(window.location.search).get("locale");
      if (locale) params.set("locale", locale);
      router.replace(`/login?${params}`);
    };
    window.addEventListener("kyaa:fan-account-missing", recover);
    return () => window.removeEventListener("kyaa:fan-account-missing", recover);
  }, [router]);

  const invalidate = useCallback(() => {
    generationRef.current += 1;
    activeRef.current = null;
    synchronizationRef.current = null;
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
    signupFunnelTracker.forgetLoginAttempt();
    resetAvatarSession();
    setError(null);
    setRecoveryPath(null);
    setReauthenticationProviders([]);
    setSnapshot({ ready: true, pending: false, ownerId: null, generation: generationRef.current, destination: null });
  }, [resetAvatarSession]);

  const assertCurrent = useCallback((ownerId: string, generation: number) => {
    const active = activeRef.current;
    const latestSdkOwner = latestSdkOwnerRef.current;
    if (!active || active.ownerId !== ownerId || active.generation !== generation || generationRef.current !== generation
      || (latestSdkOwner !== null && latestSdkOwner !== ownerId) || (active.seenSdkOwner && latestSdkOwner === null)) {
      throw new StaleLoginIdentityError();
    }
  }, []);

  const invalidateIfCurrent = useCallback((ownerId: string, generation: number) => {
    const active = activeRef.current;
    if (active?.ownerId === ownerId && active.generation === generation) invalidate();
  }, [invalidate]);

  const synchronize = useCallback((transition: ActiveTransition): Promise<void> => {
    const existing = synchronizationRef.current;
    if (existing?.ownerId === transition.ownerId && existing.generation === transition.generation) return existing.promise;
    const { ownerId, generation, locale, intent, entity, authIntent, returnTo, provisionalDestination, loginPath } = transition;
    const measurement = signupFunnelTracker.resumeLogin(toContentLocale(locale));
    let promise!: Promise<void>;
    promise = (async () => {
      let stage = refreshUser && createWallet ? "login.user" : "login.token";
      let walletDiagnostic: WalletDiagnostic | undefined;
      // The sign-in goes on without a browser wallet: the server creates it. Recorded once the session answers.
      let walletMissing: { reason: SignupReason } | null = null;
      let requestController: AbortController | null = null;
      let diagnosticClockValid = true;
      const diagnosticNow = () => {
        try { const now = performance.now(); if (Number.isFinite(now)) return now; } catch { /* optional diagnostic */ }
        diagnosticClockValid = false; return 0;
      };
      const elapsed = (start: number, cap: number) => Math.min(cap, Math.max(0, Math.round(diagnosticNow() - start))) || 0;
      try {
        if (refreshUser && createWallet) {
          // Privy: always refresh, the SDK callback may precede React's authenticated snapshot.
          const currentUser = await withOperationDeadline(refreshUser(), SDK_OPERATION_TIMEOUT_MS);
          assertCurrent(ownerId, generation);
          if (currentUser.id !== ownerId) throw new StaleLoginIdentityError();
          const hasEmbeddedWallet = (candidate: typeof currentUser) => candidate.linkedAccounts.some((account) =>
            account.type === "wallet" && account.chainType === "ethereum" && account.connectorType === "embedded" && account.walletClientType === "privy",
          );
          if (!hasEmbeddedWallet(currentUser)) {
            stage = "login.wallet";
            if (walletGaveUp(ownerId)) {
              walletMissing = { reason: "timeout" };
            } else {
              const waitStarted = diagnosticNow();
              try {
                let walletCreation = walletCreationsRef.current.get(ownerId);
                if (!walletCreation) {
                  const underlying = createWallet();
                  walletCreation = underlying;
                  walletCreationsRef.current.set(ownerId, underlying);
                  void underlying.finally(() => {
                    if (walletCreationsRef.current.get(ownerId) === underlying) walletCreationsRef.current.delete(ownerId);
                  }).catch(() => undefined);
                }
                await withOperationDeadline(walletCreation, WALLET_CREATION_TIMEOUT_MS);
                walletDiagnostic = { walletWaitOutcome: "succeeded", walletWaitMs: elapsed(waitStarted, 120_000), walletReconciliation: "not_needed", walletReconciliationMs: 0 };
              } catch (walletError) {
                const timedOut = walletError instanceof RequestTimeoutError;
                walletDiagnostic = { walletWaitOutcome: timedOut ? "timeout" : "error", walletWaitMs: elapsed(waitStarted, 120_000), walletReconciliation: "not_needed", walletReconciliationMs: 0 };
                assertCurrent(ownerId, generation);
                const reconciliationStarted = diagnosticNow();
                let reconciliation: WalletDiagnostic["walletReconciliation"];
                try {
                  const reconciledUser = await withOperationDeadline(refreshUser(), WALLET_RECONCILIATION_TIMEOUT_MS);
                  assertCurrent(ownerId, generation);
                  if (reconciledUser.id !== ownerId) throw new StaleLoginIdentityError();
                  reconciliation = hasEmbeddedWallet(reconciledUser) ? "wallet_found" : "wallet_missing";
                } catch (reconciliationError) {
                  assertCurrent(ownerId, generation);
                  if (reconciliationError instanceof StaleLoginIdentityError) throw reconciliationError;
                  reconciliation = reconciliationError instanceof RequestTimeoutError ? "timeout" : "error";
                }
                if (timedOut) walletDiagnostic = { ...walletDiagnostic, walletReconciliation: reconciliation, walletReconciliationMs: elapsed(reconciliationStarted, 30_000) };
                if (reconciliation !== "wallet_found") {
                  reportRecoveryFailure("login.wallet", walletError);
                  walletMissing = { reason: timedOut ? "timeout" : "session_error" };
                  if (timedOut && rememberWalletGaveUp(ownerId)) walletHungRef.current = true;
                }
              }
            }
            assertCurrent(ownerId, generation);
          }
          stage = "login.token";
        }
        // Cognito: the server resolved the member and its wallet at sign-in (PRIVY-EXIT-0005); the session sync only confirms it.
        let token = await withOperationDeadline(getAccessToken(), SDK_OPERATION_TIMEOUT_MS);
        assertCurrent(ownerId, generation);
        if (!token) throw new Error("Missing Privy access token");
        stage = "login.session";
        const activeRequestController = new AbortController();
        requestController = activeRequestController;
        requestControllerRef.current?.abort();
        requestControllerRef.current = activeRequestController;
        const sendSession = (accessToken: string) => withRequestDeadline(async (signal) => {
          const response = await fetch("/api/auth/session", {
            method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json", [SESSION_WALLET_DEFER_HEADER]: "deferred" },
            body: JSON.stringify({ locale: toContentLocale(locale), ...(walletMissing ? { createMissingWallet: true } : {}) }), cache: "no-store", signal,
          });
          const body = await response.json().catch(() => null) as { profile?: { completed?: boolean }; walletPending?: boolean; error?: { code?: string; providers?: unknown } } | null;
          return { response, body };
        }, { timeoutMs: SDK_OPERATION_TIMEOUT_MS, signal: activeRequestController.signal });
        let { response, body } = await sendSession(token);
        assertCurrent(ownerId, generation);
        // A token the server refused (expired in flight, issued ahead of its clock) is asked for again once. A second refusal ends the attempt:
        // the failure screen's own retry is the only way to try again, so one browser can never repeat this on its own.
        if (response.status === 401) {
          const renewed = await withOperationDeadline(getAccessToken(), SDK_OPERATION_TIMEOUT_MS);
          assertCurrent(ownerId, generation);
          if (renewed) {
            token = renewed;
            ({ response, body } = await sendSession(token));
            assertCurrent(ownerId, generation);
          }
        }
        if (!response.ok) {
          if (response.status === 403 && body?.error?.code === APPLE_REAUTHENTICATION_REQUIRED) {
            const providers = Array.isArray(body.error.providers)
              ? body.error.providers.filter((provider): provider is "apple" | "google" => provider === "apple" || provider === "google") : [];
            setReauthenticationProviders([...new Set(providers)]);
            throw new Error(APPLE_REAUTHENTICATION_REQUIRED);
          }
          if (response.status === 403 && body?.error?.code === VERIFIED_EMAIL_REQUIRED) throw new Error(VERIFIED_EMAIL_REQUIRED);
          if (body?.error?.code && permanentSignupErrors.includes(body.error.code)) throw new Error(body.error.code);
          throw new Error("Session synchronization failed");
        }
        assertCurrent(ownerId, generation);
        sdkWaitsRef.current = 0;
        // The wallet step's own failure stays on record; the same attempt then succeeds.
        if (walletMissing) signupFunnelTracker.result(measurement, "failed", "wallet", walletMissing.reason, diagnosticClockValid ? walletDiagnostic : undefined);
        signupFunnelTracker.result(measurement, "succeeded", "session", "none", diagnosticClockValid ? walletDiagnostic : undefined);
        markAvatarSessionReady(ownerId);
        window.dispatchEvent(new Event("kyaa:login-synchronized"));
        // The member row exists but the server did not see the wallet yet: ask again, without the header, for it to be linked.
        if (body?.walletPending === true) void linkWalletInBackground(token, toContentLocale(locale), walletMissing !== null);
        const returnPathname = new URL(returnTo, "https://byus.local").pathname;
        const storedIntent = readAuthIntent(getSessionStorage(), authIntent);
        const continuesFanVerification = storedIntent?.actionType === "START_FAN_VERIFICATION"
          || (intent === "passport" && entity !== null && returnPathname === `/c/${entity}/verify`);
        const destination = body?.profile?.completed || !continuesFanVerification
          ? provisionalDestination : appendLoginContext("/onboarding/profile", { returnTo, intent, entity, locale, authIntent });
        activeRef.current = { ...transition, provisionalDestination: destination };
        setError(null);
        setSnapshot({ ready: true, pending: false, ownerId, generation, destination });
        const location = browserLocation();
        forgetWalletGaveUp();
        if (walletHungRef.current) {
          window.location.replace(location && !isLoginLocation(location) ? location : destination);
          return;
        }
        // LoginPage owns return navigation after the SDK has cleaned its OAuth URL.
        if (destination !== provisionalDestination && location === provisionalDestination) (router.replace as (href: string) => void)(destination);
      } catch (caught) {
        if (caught instanceof StaleLoginIdentityError) {
          invalidateIfCurrent(ownerId, generation);
          return;
        }
        reportRecoveryFailure(stage, caught);
        try { assertCurrent(ownerId, generation); } catch { return; }
        const reason: SignupReason = caught instanceof RequestTimeoutError ? "timeout"
          : caught instanceof Error && caught.message === VERIFIED_EMAIL_REQUIRED ? "verified_email_required"
            : caught instanceof Error && caught.message === APPLE_REAUTHENTICATION_REQUIRED ? "reauthentication_required" : "session_error";
        const observedStage = signupStageSchema.safeParse(stage.replace(/^login\./, ""));
        signupFunnelTracker.result(measurement, "failed", observedStage.success ? observedStage.data : "session", reason, diagnosticClockValid ? walletDiagnostic : undefined);
        if (caught instanceof RequestTimeoutError && stage !== "login.session" && sdkWaitsRef.current < SDK_WAIT_ROUNDS - 1) {
          sdkWaitsRef.current += 1;
          setTimeout(() => resumeRef.current(generation), 0);
          return;
        }
        const nextError = caught instanceof Error && [...permanentSignupErrors, VERIFIED_EMAIL_REQUIRED, APPLE_REAUTHENTICATION_REQUIRED].includes(caught.message)
          ? caught.message : caught instanceof RequestTimeoutError ? SESSION_SYNCHRONIZATION_TIMEOUT : SESSION_SYNCHRONIZATION_FAILED;
        setError(nextError);
        setSnapshot({ ready: false, pending: false, ownerId, generation, destination: null });
        const location = browserLocation();
        const needsStep = isLoginStepError(nextError);
        // A page that skipped the browser creation and still failed lets the next try create it in the browser again.
        if (!walletHungRef.current) forgetWalletGaveUp();
        else {
          // Only a sign-in in progress raises a step again, so its new page has to be the one that starts it: /login.
          window.location.replace(!needsStep && location && !isLoginLocation(location) && location !== provisionalDestination ? location : loginPath);
          return;
        }
        // LoginStepGate draws a step wherever the fan is. On /login, LoginPage already shows the failure, and a move to
        // /login from there is taken by @modal/(.)login, which would put a second copy over it.
        if (needsStep || (location && isLoginLocation(location))) return;
        if (location === provisionalDestination || location === transition.sourceLocation) (router.replace as (href: string) => void)(loginPath);
      } finally {
        if (synchronizationRef.current?.promise === promise) synchronizationRef.current = null;
        if (requestControllerRef.current === requestController) requestControllerRef.current = null;
      }
    })();
    synchronizationRef.current = { ownerId, generation, promise };
    return promise;
  }, [assertCurrent, createWallet, getAccessToken, invalidateIfCurrent, markAvatarSessionReady, refreshUser, router]);

  const beginTransition = useCallback((input: SessionTransitionInput) => {
    const normalized = normalizedInput(input);
    const currentSdkOwner = latestSdkOwnerRef.current;
    if (currentSdkOwner && currentSdkOwner !== normalized.ownerId) {
      return false;
    }
    const current = activeRef.current;
    if (current?.ownerId === normalized.ownerId && current.loginPath === normalized.loginPath
      && synchronizationRef.current?.generation === current.generation) return true;
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
    generationRef.current += 1;
    const transition: ActiveTransition = { ...normalized, generation: generationRef.current, seenSdkOwner: currentSdkOwner === normalized.ownerId };
    activeRef.current = transition;
    sdkWaitsRef.current = 0;
    resetAvatarSession();
    setError(null); setReauthenticationProviders([]);
    setRecoveryPath(transition.loginPath);
    setSnapshot({ ready: false, pending: true, ownerId: transition.ownerId, generation: transition.generation, destination: transition.provisionalDestination });
    void synchronize(transition);
    return true;
  }, [resetAvatarSession, synchronize]);

  const restartTransition = useCallback(() => {
    const current = activeRef.current;
    if (!current) return Promise.resolve();
    generationRef.current += 1;
    const transition = { ...current, ...normalizedInput(current), generation: generationRef.current };
    activeRef.current = transition;
    resetAvatarSession();
    setError(null); setReauthenticationProviders([]);
    setSnapshot({ ready: false, pending: true, ownerId: transition.ownerId, generation: transition.generation, destination: transition.provisionalDestination });
    return synchronize(transition);
  }, [resetAvatarSession, synchronize]);
  const retryTransition = useCallback(() => { sdkWaitsRef.current = 0; return restartTransition(); }, [restartTransition]);
  useLayoutEffect(() => {
    resumeRef.current = (generation) => { if (activeRef.current?.generation === generation && generationRef.current === generation) void restartTransition(); };
  }, [restartTransition]);
  // The SDK finished after the waits ran out (the user, wallet or token came late): resume the exchange once for that change.
  const lateResumeRef = useRef<unknown>(null);
  useEffect(() => {
    const active = activeRef.current;
    if (error !== SESSION_SYNCHRONIZATION_TIMEOUT || !active || sdkOwnerId !== active.ownerId) { lateResumeRef.current = null; return; }
    if (lateResumeRef.current === null) { lateResumeRef.current = user; return; }
    if (lateResumeRef.current === user) return;
    lateResumeRef.current = user;
    void retryTransition();
  }, [error, retryTransition, sdkOwnerId, user]);

  useEffect(() => {
    if (!sdkReady) return;
    const sdkOwner = authenticated ? user?.id ?? null : null;
    const active = activeRef.current;
    if (active) {
      if (sdkOwner === active.ownerId) active.seenSdkOwner = true;
      else if (sdkOwner !== null || active.seenSdkOwner || previousSdkOwnerRef.current !== null) invalidate();
    }
    previousSdkOwnerRef.current = sdkOwner;
  }, [authenticated, invalidate, sdkReady, user?.id]);

  useEffect(() => () => {
    generationRef.current += 1;
    activeRef.current = null;
    synchronizationRef.current = null;
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
  }, []);

  const identityMismatch = Boolean(snapshot.ownerId && sdkReady && sdkOwnerId !== snapshot.ownerId);
  const value = useMemo<ByUsSessionContextValue>(() => ({
    ...snapshot,
    ready: identityMismatch ? false : snapshot.ready,
    pending: identityMismatch ? true : snapshot.pending,
    error, recoveryPath, reauthenticationProviders, beginTransition, retryTransition, resetTransition: invalidate,
  }), [beginTransition, error, identityMismatch, invalidate, reauthenticationProviders, recoveryPath, retryTransition, snapshot]);
  return <ByUsSessionContext.Provider value={value}>{children}</ByUsSessionContext.Provider>;
}
