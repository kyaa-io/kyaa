"use client";
// Privy sign-in for AUTH_PROVIDER=privy (PRIVY-RESTORE-1115). auth-root.tsx loads this file as its own chunk only in
// privy mode, so Cognito pages never download Privy. PrivyProvider holds only the island mirrors beside the page
// (the 57c922b24 island); the page reads Privy through PrivyBridgeContext, which useByUsAuth() turns into ByUsAuth.
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useMemo, useRef, type ReactNode } from "react";
import type { PrivyClientConfig } from "@privy-io/react-auth";
import { useAppLocale } from "@/components/locale-provider";
import type { ByUsAuth } from "./auth-fallback";
import { openLoginPage } from "./open-login-page";
import { AuthBootProvider, useCreateWallet, useLogin, useLoginWithOAuth, usePrivy, useUser } from "./privy-backend.island";
import { PrivyBridgeContext, type PrivyBridge, type PrivyLoginMethods, type PrivyOAuthListener } from "./privy-bridge";
import { PrivyMirrors } from "./privy-mirrors";
import { PrivyAvatarSessionBridge } from "./privy-avatar-session-bridge";
import { IslandPrivyProvider } from "@/features/auth/client/privy-provider-boundary"; // exact name: the island Vitest project swaps it
import { PRIVY_APP_ID_REQUIRED, privyProviderConfig } from "./privy-provider-config";

import { clearFanSession, FAN_SESSION_BEARER, fanSessionCookiePresent, readFanSessionHint, restoreFanSession, waitForFanAccount } from "./fan-session";
import { FanSessionKeeper } from "./fan-session-keeper";
import { withOperationDeadline } from "@/features/reliability/client/request-deadline";

/** Screens that act for a member wait this long for a token; a Privy frame that never answers then ends as an error the screen can show. */
export const ACCESS_TOKEN_DEADLINE_MS = 8_000;

/** PrivyProvider with the mirrors only. Exported for the island test root. */
export function PrivyIsland({ appId, config }: { appId: string; config: PrivyClientConfig }) {
  return <IslandPrivyProvider appId={appId} config={config}><PrivyMirrors /></IslandPrivyProvider>;
}

// Privy's public app settings (the same call the SDK makes) tell which sign-in methods are switched on in its dashboard.
const NO_EXTRA_METHODS: PrivyLoginMethods = { email: false, twitter: false };
const loginMethodsByApp = new Map<string, Promise<PrivyLoginMethods>>();
function privyLoginMethods(appId: string): Promise<PrivyLoginMethods> {
  let setting = loginMethodsByApp.get(appId);
  if (!setting) {
    setting = fetch(`https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}`, { headers: { "privy-app-id": appId } })
      .then((response) => response.ok ? response.json() as Promise<{ email_auth?: unknown; twitter_oauth?: unknown }> : null)
      .then((settings) => settings ? { email: settings.email_auth === true, twitter: settings.twitter_oauth === true } : NO_EXTRA_METHODS)
      .catch(() => NO_EXTRA_METHODS);
    loginMethodsByApp.set(appId, setting);
  }
  return setting;
}

const NO_PRIVY_TOKEN = async () => null;

/** null: nothing ended. A mistyped email code stays inside Privy's window, which says so and waits for another one. */
function oauthFailure(code: string): "cancelled" | "provider_error" | null {
  if (code === "invalid_credentials") return null;
  return code === "exited_auth_flow" || code === "oauth_user_denied" ? "cancelled" : "provider_error";
}

function PrivyBridgeProvider({ appId, children }: { appId: string; children: ReactNode }) {
  const privy = usePrivy();
  const { refreshUser } = useUser();
  const { createWallet } = useCreateWallet();
  const { login } = useLogin();
  const listeners = useRef(new Set<PrivyOAuthListener>());
  const reportFailure = useCallback((code: string) => {
    const reason = oauthFailure(code);
    if (reason) for (const listener of [...listeners.current]) listener.onError(reason);
  }, []);
  const { initOAuth, loading: oauthLoading, state: oauthState } = useLoginWithOAuth({
    onComplete: ({ user }) => { for (const listener of [...listeners.current]) listener.onComplete(user.id); },
    onError: reportFailure,
  });
  // Some failures of the return from the provider (SDK 3.35.1: a lost or changed state code, as when the sign-in ends in
  // another browser) call no callback at all; they only show in this state. Each one is reported once, to whoever listens.
  const oauthError = oauthState.status === "error" ? oauthState.error : null;
  const unreportedError = useRef<{ code: string } | null>(null);
  const flushOAuthError = useCallback(() => {
    const pending = unreportedError.current;
    if (!pending || !listeners.current.size) return;
    unreportedError.current = null;
    reportFailure(pending.code);
  }, [reportFailure]);
  const seenError = useRef<unknown>(null);
  useEffect(() => {
    if (!oauthError || seenError.current === oauthError) return;
    seenError.current = oauthError;
    unreportedError.current = { code: (oauthError as { privyErrorCode?: string }).privyErrorCode ?? "unknown_auth_error" };
    flushOAuthError();
  }, [flushOAuthError, oauthError]);
  const subscribeOAuth = useCallback((listener: PrivyOAuthListener) => {
    listeners.current.add(listener);
    flushOAuthError();
    return () => { listeners.current.delete(listener); };
  }, [flushOAuthError]);
  const { ready: privyReady, authenticated: privyAuthenticated, user, getAccessToken, logout, linkEmail } = privy;
  const privyUserId = privyAuthenticated ? user?.id ?? null : null;
  const linkedAccounts = user?.linkedAccounts;
  const [, setHintRevision] = useState(0);
  useEffect(() => {
    const changed = () => setHintRevision((value) => value + 1);
    window.addEventListener("kyaa:fan-session-changed", changed);
    window.addEventListener("storage", changed);
    return () => { window.removeEventListener("kyaa:fan-session-changed", changed); window.removeEventListener("storage", changed); };
  }, []);
  // Privy's own sign-in can end while kyaa's server cookie is still good: its refresh token runs out, or Safari clears its script-written
  // storage after 7 days without a visit. The cookie (30 days, renewed on every visit) then keeps the person signed in. The login page is
  // left out: a sign-in in progress there belongs to Privy and needs its token.
  const pathname = usePathname() ?? "";
  const onLoginPage = pathname === "/login" || pathname.startsWith("/login/");
  const [restored, setRestored] = useState<{ settled: boolean; pid: string | null }>({ settled: false, pid: null });
  const restoreWanted = privyReady && !privyAuthenticated && !onLoginPage && fanSessionCookiePresent();
  useEffect(() => {
    if (!restoreWanted || restored.settled) return;
    let alive = true;
    void restoreFanSession().then((pid) => { if (alive) setRestored({ settled: true, pid }); });
    return () => { alive = false; };
  }, [restoreWanted, restored.settled]);
  const restoredUserId = !privyAuthenticated && !onLoginPage && restored.pid && readFanSessionHint()?.pid === restored.pid ? restored.pid : null;
  const userId = privyUserId ?? restoredUserId;
  const authenticated = userId !== null;
  // A page that may restore a session is not ready until the server has answered, so it never flashes the signed-out screen first.
  const ready = privyReady && !(restoreWanted && !restored.settled);
  const authUser = useMemo(() => userId ? { id: userId, linkedAccounts: privyUserId ? linkedAccounts ?? [] : [] } : null, [linkedAccounts, privyUserId, userId]);
  const hasSession = Boolean(userId && readFanSessionHint()?.pid === userId);
  // The sign-in exchange (getPrivyAccessToken) keeps its own, longer deadline in the session provider.
  const boundedAccessToken = useCallback(() => withOperationDeadline(getAccessToken(), ACCESS_TOKEN_DEADLINE_MS), [getAccessToken]);
  const fanToken = useCallback(async () => userId && readFanSessionHint()?.pid === userId ? FAN_SESSION_BEARER : boundedAccessToken(), [boundedAccessToken, userId]);
  // No server session yet: a new member's account row does not exist until the sign-in synchronization ends, so protected calls wait for it (bounded).
  const awaitedAccessToken = useCallback(async () => {
    if (privyUserId) await waitForFanAccount(privyUserId);
    return userId && readFanSessionHint()?.pid === userId ? FAN_SESSION_BEARER : boundedAccessToken();
  }, [boundedAccessToken, privyUserId, userId]);
  const signOut = useCallback(async () => { await clearFanSession(); setRestored({ settled: false, pid: null }); await logout(); }, [logout]);
  // A restored session holds no Privy token. What needs one (account deletion, the sign-in synchronization) asks for a fresh sign-in.
  const auth = useMemo<ByUsAuth>(() => ({ ready, authenticated, user: authUser, getPrivyAccessToken: privyUserId || !restoredUserId ? getAccessToken : NO_PRIVY_TOKEN, getAccessToken: hasSession ? fanToken : awaitedAccessToken, logout: signOut, login: openLoginPage }), [authUser, authenticated, awaitedAccessToken, fanToken, getAccessToken, hasSession, privyUserId, restoredUserId, signOut, ready]);
  const value = useMemo<PrivyBridge>(() => ({
    auth,
    oauthLoading,
    startOAuth: (provider) => initOAuth({ provider }).then(() => undefined),
    subscribeOAuth,
    loginMethodsAvailable: () => privyLoginMethods(appId),
    openEmailLogin: () => login({ loginMethods: ["email"] }),
    openEmailLink: () => linkEmail(),
    openGoogleLogin: () => login({ loginMethods: ["google"] }),
    refreshUser: () => refreshUser(),
    createWallet: () => Promise.resolve(createWallet({ createAdditional: false })),
  }), [appId, auth, createWallet, initOAuth, linkEmail, login, oauthLoading, refreshUser, subscribeOAuth]);
  return <PrivyBridgeContext.Provider value={value}><FanSessionKeeper ownerId={userId} getPrivyAccessToken={getAccessToken} onAccountUnavailable={signOut} />{children}</PrivyBridgeContext.Provider>;
}

export default function PrivyAuthRoot({ appId, appleLoginEnabled, testAccountLoginEnabled, children }: {
  appId: string;
  appleLoginEnabled: boolean;
  testAccountLoginEnabled: boolean;
  children: ReactNode;
}) {
  const { locale } = useAppLocale();
  const config = useMemo(() => privyProviderConfig({ locale, authProvider: "privy", appleLoginEnabled, testAccountLoginEnabled }), [locale, appleLoginEnabled, testAccountLoginEnabled]);
  if (!appId) throw new Error(PRIVY_APP_ID_REQUIRED);
  return <AuthBootProvider>
    <PrivyIsland appId={appId} config={config} />
    <PrivyBridgeProvider appId={appId}><PrivyAvatarSessionBridge>{children}</PrivyAvatarSessionBridge></PrivyBridgeProvider>
  </AuthBootProvider>;
}
