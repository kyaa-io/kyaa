"use client";
// Privy sign-in for AUTH_PROVIDER=privy (PRIVY-RESTORE-1115). auth-root.tsx loads this file as its own chunk only in
// privy mode, so Cognito pages never download Privy. PrivyProvider holds only the island mirrors beside the page
// (the 57c922b24 island); the page reads Privy through PrivyBridgeContext, which useByUsAuth() turns into ByUsAuth.
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useState, useMemo, useRef, type ReactNode } from "react";
import { useAppLocale } from "@/components/locale-provider";
import type { ByUsAuth } from "./auth-fallback";
import { openLoginPage } from "./open-login-page";
import { AuthBootProvider, useCreateWallet, useLogin, useLoginWithOAuth, usePrivy, useUser } from "./privy-backend.island";
import { PrivyBridgeContext, type PrivyBridge, type PrivyLoginMethods, type PrivyOAuthListener } from "./privy-bridge";
import { PrivyAvatarSessionBridge } from "./privy-avatar-session-bridge";
import { pathNeedsPrivySdk, signInTracePresent } from "./privy-sdk-demand";
import { PRIVY_APP_ID_REQUIRED, privyProviderConfig } from "./privy-provider-config";

import { clearFanSession, FAN_SESSION_BEARER, fanSessionCookiePresent, readFanSessionHint, restoreFanSession } from "./fan-session";
import { FanSessionKeeper } from "./fan-session-keeper";
import { withOperationDeadline } from "@/features/reliability/client/request-deadline";

/** Screens that act for a member wait this long for a token; a Privy frame that never answers then ends as an error the screen can show. */
export const ACCESS_TOKEN_DEADLINE_MS = 8_000;

// The SDK side of the island is its own chunk. A page the server already knows needs it (a member's cookie, the login page) renders it on
// the server, so its script is in the first HTML as before; any other page fetches it in the browser when a sign-in trace shows up.
const SdkIslandInHtml = dynamic(() => import("./privy-sdk-island"));
const SdkIslandInBrowser = dynamic(() => import("./privy-sdk-island"), { ssr: false });
const loadSdkIsland = () => import("./privy-sdk-island");

/** unknown: the browser has not looked for sign-in traces yet (the page is not ready). off: no trace, the visitor is a guest and the SDK is not loaded. on: the SDK runs. */
type SdkMode = "unknown" | "off" | "on";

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

function PrivyBridgeProvider({ appId, sdk, needSdk, children }: { appId: string; sdk: SdkMode; needSdk: () => void; children: ReactNode }) {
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
  // Without the SDK a guest has no token and nothing to sign out of; with it the SDK answers (a call made before it is attached waits for it).
  const sdkOn = sdk === "on";
  const { user, logout: sdkLogout, linkEmail: sdkLinkEmail } = privy;
  const privyReady = sdkOn ? privy.ready : sdk === "off";
  const privyAuthenticated = sdkOn && privy.authenticated;
  const getAccessToken = sdkOn ? privy.getAccessToken : NO_PRIVY_TOKEN;
  const logout = useCallback(() => { needSdk(); return sdkLogout(); }, [needSdk, sdkLogout]);
  const linkEmail = useCallback(() => { needSdk(); return sdkLinkEmail(); }, [needSdk, sdkLinkEmail]);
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
  const signOut = useCallback(async () => { await clearFanSession(); setRestored({ settled: false, pid: null }); await logout(); }, [logout]);
  // A restored session holds no Privy token. What needs one (account deletion, the sign-in synchronization) asks for a fresh sign-in.
  const auth = useMemo<ByUsAuth>(() => ({ ready, authenticated, user: authUser, getPrivyAccessToken: privyUserId || !restoredUserId ? getAccessToken : NO_PRIVY_TOKEN, getAccessToken: hasSession ? fanToken : boundedAccessToken, logout: signOut, login: openLoginPage }), [authUser, authenticated, boundedAccessToken, fanToken, getAccessToken, hasSession, privyUserId, restoredUserId, signOut, ready]);
  const value = useMemo<PrivyBridge>(() => ({
    auth,
    oauthLoading,
    startOAuth: (provider) => { needSdk(); return initOAuth({ provider }).then(() => undefined); },
    subscribeOAuth,
    loginMethodsAvailable: () => privyLoginMethods(appId),
    openEmailLogin: () => { needSdk(); return login({ loginMethods: ["email"] }); },
    openEmailLink: () => linkEmail(),
    openGoogleLogin: () => { needSdk(); return login({ loginMethods: ["google"] }); },
    refreshUser: () => { needSdk(); return refreshUser(); },
    createWallet: () => { needSdk(); return Promise.resolve(createWallet({ createAdditional: false })); },
  }), [appId, auth, createWallet, initOAuth, linkEmail, login, needSdk, oauthLoading, refreshUser, subscribeOAuth]);
  return <PrivyBridgeContext.Provider value={value}><FanSessionKeeper ownerId={userId} getPrivyAccessToken={getAccessToken} onAccountUnavailable={signOut} />{children}</PrivyBridgeContext.Provider>;
}

export default function PrivyAuthRoot({ appId, appleLoginEnabled, testAccountLoginEnabled, sdkWanted = true, children }: {
  appId: string;
  appleLoginEnabled: boolean;
  testAccountLoginEnabled: boolean;
  /** The server's answer (privySdkWantedByServer). Default true: the SDK is part of the first HTML, as it was before the deferral. */
  sdkWanted?: boolean;
  children: ReactNode;
}) {
  const { locale } = useAppLocale();
  const config = useMemo(() => privyProviderConfig({ locale, authProvider: "privy", appleLoginEnabled, testAccountLoginEnabled }), [locale, appleLoginEnabled, testAccountLoginEnabled]);
  const pathname = usePathname() ?? "";
  const pathWantsSdk = pathNeedsPrivySdk(pathname);
  // Once the SDK is wanted it stays: a member who signed in must not lose it when the next page does not need it.
  const [decision, setDecision] = useState<SdkMode>(sdkWanted || pathWantsSdk ? "on" : "unknown");
  const [sdkInHtml] = useState(sdkWanted || pathWantsSdk);
  const needSdk = useCallback(() => setDecision("on"), []);
  // Before the first paint of a page the server did not hand the SDK to: look for what a signed-in member leaves behind. A page that is
  // ready earlier than this would show the signed-out screen to a member for one frame (and screens that send guests away would fire).
  useLayoutEffect(() => {
    if (pathWantsSdk) setDecision("on");
    else if (decision === "unknown") setDecision(signInTracePresent() ? "on" : "off");
  }, [decision, pathWantsSdk]);
  useEffect(() => {
    if (decision === "on") return;
    // Signed in from another tab: Privy writes its token to this storage, and kyaa's hint follows.
    const changed = () => { if (signInTracePresent()) setDecision("on"); };
    // The first touch of a link to the login page starts the download, so the login window opens without waiting for it.
    const touched = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link && /^\/login(?:[/?#]|$)/.test(link.getAttribute("href") ?? "")) void loadSdkIsland();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("kyaa:fan-session-changed", changed);
    document.addEventListener("pointerdown", touched, { passive: true });
    return () => { window.removeEventListener("storage", changed); window.removeEventListener("kyaa:fan-session-changed", changed); document.removeEventListener("pointerdown", touched); };
  }, [decision]);
  const sdk: SdkMode = pathWantsSdk ? "on" : decision;
  if (!appId) throw new Error(PRIVY_APP_ID_REQUIRED);
  const SdkIsland = sdkInHtml ? SdkIslandInHtml : SdkIslandInBrowser;
  return <AuthBootProvider>
    {sdk === "on" && <SdkIsland appId={appId} config={config} />}
    <PrivyBridgeProvider appId={appId} sdk={sdk} needSdk={needSdk}><PrivyAvatarSessionBridge>{children}</PrivyAvatarSessionBridge></PrivyBridgeProvider>
  </AuthBootProvider>;
}
