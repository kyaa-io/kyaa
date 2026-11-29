"use client";
// Privy sign-in for AUTH_PROVIDER=privy (PRIVY-RESTORE-1115). auth-root.tsx loads this file as its own chunk only in
// privy mode, so Cognito pages never download Privy. PrivyProvider holds only the island mirrors beside the page
// (the 57c922b24 island); the page reads Privy through PrivyBridgeContext, which useByUsAuth() turns into ByUsAuth.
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

import { clearFanSession, FAN_SESSION_BEARER, readFanSessionHint } from "./fan-session";
import { FanSessionKeeper } from "./fan-session-keeper";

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
  const { ready, authenticated, user, getAccessToken, logout, linkEmail } = privy;
  const userId = authenticated ? user?.id ?? null : null;
  const linkedAccounts = user?.linkedAccounts;
  const authUser = useMemo(() => userId ? { id: userId, linkedAccounts: linkedAccounts ?? [] } : null, [linkedAccounts, userId]);
  const [, setHintRevision] = useState(0);
  useEffect(() => {
    const changed = () => setHintRevision((value) => value + 1);
    window.addEventListener("kyaa:fan-session-changed", changed);
    window.addEventListener("storage", changed);
    return () => { window.removeEventListener("kyaa:fan-session-changed", changed); window.removeEventListener("storage", changed); };
  }, []);
  const hasSession = Boolean(userId && readFanSessionHint()?.pid === userId);
  const fanToken = useCallback(async () => userId && readFanSessionHint()?.pid === userId ? FAN_SESSION_BEARER : getAccessToken(), [getAccessToken, userId]);
  const signOut = useCallback(async () => { await clearFanSession(); await logout(); }, [logout]);
  const auth = useMemo<ByUsAuth>(() => ({ ready, authenticated, user: authUser, getPrivyAccessToken: getAccessToken, getAccessToken: hasSession ? fanToken : getAccessToken, logout: signOut, login: openLoginPage }), [authUser, authenticated, fanToken, getAccessToken, hasSession, signOut, ready]);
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
