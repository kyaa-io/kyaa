"use client";

import { untypedRouter } from "@/lib/navigation/untyped";
import { rememberSession } from "@/features/auth/client/session-hint";
import { toContentLocale } from "@/i18n/locales";
import { measureHandoffAttempt } from "./landing-browser-dialog";
import { growthSignupCopy } from "@/i18n/growth-signup";
import type { AppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/components__login-page";
import { additionalLocales, translate } from "@/i18n/messages";
import { usePageLocale } from "@/components/locale-provider";
import { readAccountSwitch } from "@/features/auth/client/account-switch";

import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { usePrivyBridge, type PrivyLoginMethods } from "@/features/auth/client/privy-bridge";
import { getOAuthStartGuard } from "../features/reliability/client/oauth-start";
import Image, { getImageProps } from "next/image";
import Link from "./fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { withLocalePath } from "./locale-path";
import { Mail, X } from "lucide-react";
import { AppleMark, ArrowRight, GoogleMark, XMark } from "./icons";
import { appendLoginContext, sanitizeAuthIntentId, sanitizeEntity, sanitizeIntent, sanitizeReturnTo } from "./login-intent";
import { BottomSheet, Dialog } from "./ui/overlay/accessible-overlay";
import { FanSiteFooter } from "./fan-shell/fan-site-footer";
import { FanLanguageSwitch } from "./fan-shell/fan-language-switch";
import { FanAction } from "./fan-ui/fan-action";
import { FanState } from "./fan-ui/fan-state";
import {
  APPLE_REAUTHENTICATION_REQUIRED,
  SESSION_SYNCHRONIZATION_FAILED,
  SESSION_SYNCHRONIZATION_TIMEOUT,
  VERIFIED_EMAIL_REQUIRED,
  useByUsSession,
} from "./byus-session-provider";
import {
  RequestTimeoutError,
  reportRecoveryFailure,
  withOperationDeadline,
  withRequestDeadline,
} from "../features/reliability/client/request-deadline";
import { signupFunnelTracker, type LoginMeasurementAttempt } from "../features/analytics/client/signup-funnel-tracker";
import { customSocialContinue } from "@/i18n/catalogs/components__custom-social-auth";
import { isIosInstagram, isXBrowser, landingHandoff, planGoogleLogin, requiresGoogleBrowserHandoff } from "./login-browser-policy";
import { withStoredEventSourceReturn } from "../features/analytics/client/use-event-source-tag";
import styles from "./login-page.module.css";
import { emailLoginCopy } from "@/i18n/catalogs/components__email-login";
import { EmailLoginForm } from "./email-login-form";
import { InAppBrowserArt } from "./in-app-browser-art";

const loginBackground = {
  desktop: "/images/login/spectrum-light.webp",
  mobile: "/images/login/spectrum-light-mobile.webp",
} as const;

const passportPreview = "/images/passport/passport-open-book.svg";

type LoginPageProps = {
  presentation?: "standalone" | "overlay";
  appleLoginEnabled?: boolean;
  /** Kakao Login through the Cognito pool's OIDC provider (COGNITO_KAKAO_ENABLED). */
  cognitoKakaoEnabled?: boolean;
};

const LOGIN_READINESS_TIMEOUT = "LOGIN_READINESS_TIMEOUT";
const SDK_OPERATION_TIMEOUT_MS = 30_000;
// Sign-ins that leave this page for the provider and come back with privy_oauth_* parameters.
const REDIRECT_PROVIDERS: ReadonlyArray<string> = ["google", "apple", "twitter"];
// A stalled sign-in SDK shows the retry state instead of a button that stays on "Preparing sign-in".
const LOGIN_READY_TIMEOUT_MS = 8_000;
const subscribeToBrowserPolicy = () => () => {};
// A page opened from the iOS home screen has no "Safari/" token either, but Google sign-in works there.
const isStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true;
const getBrowserHandoffSnapshot = () => requiresGoogleBrowserHandoff(navigator.userAgent, isStandalone());
const getServerBrowserHandoffSnapshot = () => false;
const getIosInstagramSnapshot = () => isIosInstagram(navigator.userAgent);

class StaleLoginIdentityError extends Error {
  constructor() {
    super("Login identity changed");
    this.name = "StaleLoginIdentityError";
  }
}

function loginSessionCopy({
  locale,
  ready,
  error,
}: {
  locale: AppLocale;
  ready: boolean;
  error: string | null;
}): { title: string; description?: string } {
  if (error === APPLE_REAUTHENTICATION_REQUIRED) {
    return ({ ko: { title: "계정을 다시 확인해 주세요.", description: "Apple 계정 연결이 변경되었어요. 기존 계정으로 인증하면 계속할 수 있어요." }, mn: { title: "Verify your account again.", description: "Your Apple account connection has changed. Verify with your existing account to continue." }, en: { title: "Verify your account again.", description: "Your Apple account connection has changed. Verify with your existing account to continue." }, ...additionalLocales((translationLocale) => ({ title: localizedMessages.m9bd003de190a[translationLocale], description: localizedMessages.m2962318754ff[translationLocale] })) })[locale];
  }
  if (error === VERIFIED_EMAIL_REQUIRED) {
    return ({ ko: {
          title: "이 계정에서 확인된 이메일을 찾을 수 없어요.",
          description: "로그아웃한 뒤 이메일 공유가 가능한 계정으로 다시 로그인해 주세요.",
        }, mn: {
          title: "We couldn't find a verified email for this account.",
          description: "Sign out, then choose an account that can share a verified email.",
        }, en: {
          title: "We couldn't find a verified email for this account.",
          description: "Sign out, then choose an account that can share a verified email.",
        }, ...additionalLocales((translationLocale) => ({
          title: localizedMessages.mf07a6ae0e0e2[translationLocale],
          description: localizedMessages.mb087ac335c7a[translationLocale],
        })) })[locale];
  }
  if (error === LOGIN_READINESS_TIMEOUT) {
    return ({ ko: { title: "로그인 준비가 오래 걸리고 있어요.", description: "다시 확인하면 이 화면에서 로그인을 이어갈 수 있어요." }, mn: { title: "Sign-in is taking longer than expected.", description: "Check again to continue signing in from this screen." }, en: { title: "Sign-in is taking longer than expected.", description: "Check again to continue signing in from this screen." }, ...additionalLocales((translationLocale) => ({ title: localizedMessages.mbca39c0aeeae[translationLocale], description: localizedMessages.ma8df20d6ade0[translationLocale] })) })[locale];
  }
  if (error === SESSION_SYNCHRONIZATION_TIMEOUT) {
    return ({ ko: { title: "로그인 연결이 오래 걸리고 있어요.", description: "현재 계정을 유지한 채 다시 시도해 주세요." }, mn: { title: "Finishing sign-in is taking longer than expected.", description: "Try again with the account you’re currently using." }, en: { title: "Finishing sign-in is taking longer than expected.", description: "Try again with the account you’re currently using." }, ...additionalLocales((translationLocale) => ({ title: localizedMessages.m3f9f50c0c146[translationLocale], description: localizedMessages.m3e60a6698eaa[translationLocale] })) })[locale];
  }
  if (error) {
    return ({ ko: {
          title: "로그인 정보를 안전하게 연결하지 못했어요.",
          description: "잠시 후 다시 시도해 주세요.",
        }, mn: {
          title: "We couldn't finish signing you in.",
          description: "Please try again in a moment.",
        }, en: {
          title: "We couldn't finish signing you in.",
          description: "Please try again in a moment.",
        }, ...additionalLocales((translationLocale) => ({
          title: localizedMessages.m069bbd166b2f[translationLocale],
          description: localizedMessages.m8a1a1559dbb1[translationLocale],
        })) })[locale];
  }
  if (!ready) {
    return {
      title: locale === "ko" ? "로그인 상태를 확인하고 있어요." : translate(locale, localizedMessages.m995f202408b2, "Checking your sign-in."),
    };
  }
  return {
    title: locale === "ko" ? "로그인 상태를 연결하고 있어요." : translate(locale, localizedMessages.m91f394c1ddcb, "Finishing sign-in."),
  };
}

function useMobileLoginPresentation() {
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 47.999rem)");
    const synchronize = () => setMobile(media.matches);
    synchronize();
    media.addEventListener("change", synchronize);
    return () => media.removeEventListener("change", synchronize);
  }, []);

  return mobile;
}

/** Reasons the server refused a Cognito sign-in (server/auth/cognito/kyaa-identity.ts). No session was created. */
function blockedSignInMessage(locale: AppLocale, reason: string | null): string | null {
  if (reason === "email_in_use") return locale === "ko" ? "이 이메일을 쓰는 kyaa 계정이 이미 있어요. 처음 가입할 때 쓴 방법으로 로그인해 주세요." : translate(locale, localizedMessages.mkyaaEmailInUse, "A kyaa account already uses this email. Sign in with the method you used when you joined.");
  if (reason === "inactive") return locale === "ko" ? "이용이 중지된 계정이에요." : translate(locale, localizedMessages.mkyaaAccountInactive, "This account is no longer active.");
  if (reason === "callback_failed") return locale === "ko" ? "로그인을 마치지 못했어요. 다시 시도해 주세요." : translate(locale, localizedMessages.mkyaaCallbackFailed, "We couldn't finish signing you in. Please try again.");
  if (reason === "ambiguous" || reason === "wallet_missing" || reason === "provider_required") return locale === "ko" ? "계정을 확인하지 못했어요. 이용 안내의 문의하기로 kyaa 운영팀에 알려 주세요." : translate(locale, localizedMessages.mkyaaAccountReview, "We couldn't verify your account. Let us know through support.");
  return null;
}

export function LoginPage({
  presentation = "standalone",
  appleLoginEnabled = false,
  cognitoKakaoEnabled = false,
}: LoginPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { ready, authenticated, getAccessToken: legacyGetAccessToken, getPrivyAccessToken, logout, user } = useByUsAuth();
  const privyUserId = user?.id;
  // Privy mode only (AUTH_PROVIDER=privy): Google and Apple start in Privy and return here with privy_oauth_* parameters.
  const getAccessToken = getPrivyAccessToken ?? legacyGetAccessToken;
  const privy = usePrivyBridge();
  const oauthGuard = getOAuthStartGuard();
  const byUsSession = useByUsSession();
  const [error, setError] = useState<string | null>(null);
  const embeddedBrowser = useSyncExternalStore(subscribeToBrowserPolicy, getBrowserHandoffSnapshot, getServerBrowserHandoffSnapshot);
  const iosInstagram = useSyncExternalStore(subscribeToBrowserPolicy, getIosInstagramSnapshot, getServerBrowserHandoffSnapshot);
  // Email and X show only once Privy says they are switched on; before that a tap would end in "not allowed".
  const [privyMethods, setPrivyMethods] = useState<PrivyLoginMethods>({ email: false, twitter: false });
  const [linkCopyState, setLinkCopyState] = useState<"idle" | "copied" | "failed">("idle");
  // Set while the browser leaves for Cognito; a second tap must not start another authorization.
  const [oauthStarting, setOauthStarting] = useState(false);
  const [reauthenticationStarting, setReauthenticationStarting] = useState(false);
  const [reauthenticationFailed, setReauthenticationFailed] = useState(false);
  const [readinessAttempt, setReadinessAttempt] = useState(0);
  const reauthenticationStartRef = useRef(false);
  const activeIdentityRef = useRef<string | null>(privyUserId ?? null);
  const identityGenerationRef = useRef(0);
  const mountedRef = useRef(true);
  const attemptedTransitionRef = useRef<string | null>(null);
  const navigatedTransitionRef = useRef<string | null>(null);
  const loginMeasurementRef = useRef<LoginMeasurementAttempt | null>(null);
  // Identity lives only in component memory; it is never sent to anonymous analytics.
  const loginMeasurementOwnerRef = useRef<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const sessionErrorRef = useRef<HTMLDivElement>(null);
  const mobilePresentation = useMobileLoginPresentation();
  const locale = usePageLocale();
  // An account switch that went through the provider's sign-out page lands here without returnTo; this tab remembers the public page.
  const [switchReturn, setSwitchReturn] = useState<string | null>(null);
  useEffect(() => { setSwitchReturn(readAccountSwitch()?.returnTo ?? null); }, []);
  const returnTo = useMemo(() => withLocalePath(sanitizeReturnTo(searchParams.get("returnTo") ?? switchReturn), locale), [searchParams, switchReturn, locale]);
  const intent = useMemo(() => sanitizeIntent(searchParams.get("intent")), [searchParams]);
  const entity = useMemo(() => sanitizeEntity(searchParams.get("entity")), [searchParams]);
  const authIntent = useMemo(() => sanitizeAuthIntentId(searchParams.get("authIntent")), [searchParams]);
  const transitionKey = `${privyUserId ?? ""}|${returnTo}|${locale}|${intent ?? ""}|${entity ?? ""}|${authIntent ?? ""}`;
  const assertCurrentIdentity = useCallback((userId: string, generation: number) => {
    if (!mountedRef.current || activeIdentityRef.current !== userId || identityGenerationRef.current !== generation) {
      throw new StaleLoginIdentityError();
    }
  }, []);
  const synchronizeSession = useCallback((completedUserId?: string) => {
    const expectedUserId = completedUserId ?? privyUserId;
    if (!expectedUserId) return Promise.resolve();
    const attemptKey = `${expectedUserId}|${returnTo}|${locale}|${intent ?? ""}|${entity ?? ""}|${authIntent ?? ""}`;
    if (attemptedTransitionRef.current === attemptKey) return;
    const accepted = byUsSession.beginTransition({ ownerId: expectedUserId, returnTo, locale, intent, entity, authIntent });
    if (!accepted) return;
    // A rejected early callback must not suppress the later authenticated snapshot.
    attemptedTransitionRef.current = attemptKey;
    loginMeasurementOwnerRef.current = expectedUserId;
    activeIdentityRef.current = expectedUserId;
    identityGenerationRef.current += 1;
    setError(null);
  }, [authIntent, byUsSession, entity, intent, locale, privyUserId, returnTo]);
  const loginError = (iosInstagram && !ready && !oauthStarting && error === LOGIN_READINESS_TIMEOUT ? null : error) ?? blockedSignInMessage(locale, searchParams.get("authError")) ?? (searchParams.get("reauth") === "failed"
      ? locale === "ko" ? "계정을 확인하지 못했어요. 다시 로그인해 주세요." : translate(locale, localizedMessages.m944ca3336d23, "We couldn't verify your account. Please sign in again.")
      : null);
  const restartOAuthPath = appendLoginContext("/login", { returnTo, locale, intent, entity, authIntent });
  // The sign-in address handed to another browser. Session storage stays behind, so the event tag travels in returnTo.
  const handoffLoginUrl = useCallback(() => {
    const handed = new URL(appendLoginContext("/login", {
      returnTo: withStoredEventSourceReturn(returnTo), locale, intent, entity, authIntent,
    }), window.location.origin);
    // The campaign tag also rides on the sign-in address itself, so the browser it opens in records where the visit came from.
    const tagged = new URL(returnTo, window.location.origin);
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
      const value = tagged.searchParams.get(key);
      if (value) handed.searchParams.set(key, value);
    }
    return handed.href;
  }, [authIntent, entity, intent, locale, returnTo]);
  const oauthReturnPending = privy !== null && ["privy_oauth_code", "privy_oauth_state", "privy_oauth_provider"].some((key) => searchParams.has(key));
  // One message for every Privy way in: naming Google or Apple was wrong after an email or X sign-in.
  const privyLoginErrorMessage = blockedSignInMessage(locale, "callback_failed")!;

  const startOAuthLogin = useCallback((provider: "google" | "apple" | "kakao" | "twitter") => {
    if (provider === "google") {
      const loginUrl = handoffLoginUrl();
      const plan = planGoogleLogin(navigator.userAgent, loginUrl, isStandalone());
      if (plan.kind !== "continue") {
        setLinkCopyState("idle");
        setError(null);
        // The copy-link notice stays visible in in-app browsers, so a failed hand-off never leaves the user stuck.
        if (plan.kind === "external") {
          if (iosInstagram) {
          // Copy inside the tap so the link is already on the clipboard if the app ignores the hand-off.
          try {
            void navigator.clipboard.writeText(loginUrl).then(() => setLinkCopyState("copied"), () => setLinkCopyState("failed"));
          } catch {
            // Clipboard unavailable: show the selectable link so the tap never looks like a no-op.
            setLinkCopyState("failed");
          }
          }
          window.location.assign(plan.url);
        }
        return;
      }
    }
    if (privy) {
      if (provider === "kakao" || oauthStarting || oauthGuard.getSnapshot() !== "idle") return;
      setError(null);
      setOauthStarting(true);
      const measurement = signupFunnelTracker.beginLogin(provider, "provider", toContentLocale(locale));
      loginMeasurementRef.current = measurement;
      void oauthGuard.start(() => privy.startOAuth(provider), SDK_OPERATION_TIMEOUT_MS)
        ?.catch((caught) => {
          reportRecoveryFailure("login.oauth", caught);
          signupFunnelTracker.result(measurement, "failed", "oauth", caught instanceof RequestTimeoutError ? "timeout" : "provider_error");
          if (!mountedRef.current) return;
          setOauthStarting(false);
          setError(privyLoginErrorMessage);
        });
      return;
    }
    if (oauthStarting || provider === "twitter") return;
    setError(null);
    setOauthStarting(true);
    loginMeasurementRef.current = signupFunnelTracker.beginLogin(provider, "provider", toContentLocale(locale));
    // 돌아온 첫 화면에서 세션 확인 전에 공개 값을 그리지 않게 표시를 남긴다. 로그인을 그만두면 다음 확인 때 지워진다.
    rememberSession(true);
    window.location.assign(new URL(`/api/auth/cognito/start?${new URLSearchParams({ provider, returnTo, locale })}`, window.location.origin).href);
  }, [handoffLoginUrl, iosInstagram, locale, oauthGuard, oauthStarting, privy, privyLoginErrorMessage, returnTo]);

  useEffect(() => {
    if (!privy) return;
    let current = true;
    void privy.loginMethodsAvailable().then((methods) => { if (current) setPrivyMethods(methods); });
    return () => { current = false; };
  }, [privy]);

  useEffect(() => privy?.subscribeOAuth({
    // The OAuth result can arrive on the return page before Privy reports `authenticated`.
    onComplete: (userId) => { void synchronizeSession(userId); },
    onError: (reason = "provider_error") => {
      const measurement = loginMeasurementRef.current ?? signupFunnelTracker.pendingLogin();
      if (measurement?.trigger === "provider" && !measurement.failed && !measurement.succeeded) signupFunnelTracker.result(measurement, "failed", "oauth", reason);
      setOauthStarting(false);
      // The fan closed the window or said no: the sign-in buttons are enough, nothing failed.
      setError(reason === "cancelled" ? null : privyLoginErrorMessage);
    },
  }), [privy, privyLoginErrorMessage, synchronizeSession]);

  // A redirect sign-in that comes back without its result (back button, a closed provider page) ends here, so it is not
  // left without an end record.
  const endAbandonedRedirect = useCallback(() => {
    const pending = signupFunnelTracker.pendingLogin();
    if (pending?.trigger === "provider" && !pending.failed && REDIRECT_PROVIDERS.includes(pending.provider)) {
      signupFunnelTracker.result(pending, "failed", "oauth", "cancelled");
    }
  }, []);
  const openedWithOAuthReturnRef = useRef(oauthReturnPending);
  const redirectReturnCheckedRef = useRef(false);
  useEffect(() => {
    if (!privy || !ready || redirectReturnCheckedRef.current) return;
    redirectReturnCheckedRef.current = true;
    if (!authenticated && !openedWithOAuthReturnRef.current && oauthGuard.getSnapshot() === "idle") endAbandonedRedirect();
  }, [authenticated, endAbandonedRedirect, oauthGuard, privy, ready]);
  useEffect(() => {
    if (!privy) return;
    // The browser's back button can restore this page as it was when it left: busy buttons and all.
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted || oauthGuard.getSnapshot() !== "idle") return;
      setOauthStarting(false);
      endAbandonedRedirect();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [endAbandonedRedirect, oauthGuard, privy]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      identityGenerationRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const currentUserId = privyUserId ?? null;
    if (activeIdentityRef.current === currentUserId) return;
    if (loginMeasurementOwnerRef.current !== null && loginMeasurementOwnerRef.current !== currentUserId) {
      signupFunnelTracker.forgetLoginAttempt();
      loginMeasurementRef.current = null;
      loginMeasurementOwnerRef.current = null;
    }
    attemptedTransitionRef.current = null;
    navigatedTransitionRef.current = null;
    activeIdentityRef.current = currentUserId;
    identityGenerationRef.current += 1;
  }, [privyUserId]);

  useEffect(() => {
    if (ready) {
      setError((current) => current === LOGIN_READINESS_TIMEOUT ? null : current);
      return;
    }
    const timeout = window.setTimeout(() => {
      reportRecoveryFailure("login.ready", new RequestTimeoutError(LOGIN_READY_TIMEOUT_MS));
      signupFunnelTracker.result(loginMeasurementRef.current ?? signupFunnelTracker.pendingLogin(), "failed", "ready", "timeout");
      setError(LOGIN_READINESS_TIMEOUT);
    }, LOGIN_READY_TIMEOUT_MS);
    return () => window.clearTimeout(timeout);
  }, [readinessAttempt, ready]);

  useEffect(() => {
    if (ready && authenticated && privyUserId && !byUsSession.error && attemptedTransitionRef.current !== transitionKey) {
      void synchronizeSession();
    }
  }, [authenticated, byUsSession.error, ready, privyUserId, synchronizeSession, transitionKey]);

  useEffect(() => {
    const interruptedTransition = ready && authenticated && Boolean(privyUserId)
      && attemptedTransitionRef.current === transitionKey && byUsSession.ownerId === null
      && byUsSession.generation > 0 && !byUsSession.error;
    // An invalidated owner transaction must offer explicit recovery, not spin
    // forever or repeatedly restart against a conflicting SDK user response.
    if (interruptedTransition) setError(SESSION_SYNCHRONIZATION_FAILED);
  }, [authenticated, byUsSession.error, byUsSession.generation, byUsSession.ownerId, privyUserId, ready, transitionKey]);

  useEffect(() => {
    // Privy calls onComplete before finally replacing the OAuth URL. Navigating
    // inside that callback lets Next's later history restore cancel the move.
    if (oauthReturnPending || !ready || !authenticated || !privyUserId
      || byUsSession.ownerId !== privyUserId || byUsSession.error || !byUsSession.destination
      || byUsSession.recoveryPath !== restartOAuthPath) return;
    const navigationKey = `${privyUserId}|${byUsSession.generation}|${byUsSession.destination}`;
    if (navigatedTransitionRef.current === navigationKey) return;
    navigatedTransitionRef.current = navigationKey;
    untypedRouter(router).replace(byUsSession.destination as Route);
  }, [authenticated, byUsSession.destination, byUsSession.error, byUsSession.generation, byUsSession.ownerId, byUsSession.recoveryPath, oauthReturnPending, privyUserId, ready, restartOAuthPath, router]);

  useEffect(() => {
    if (!(authenticated ? (byUsSession.error ?? error) : loginError)) return;
    if (authenticated) {
      sessionErrorRef.current?.focus();
      return;
    }
    errorRef.current?.focus();
  }, [authenticated, byUsSession.error, error, loginError]);

  const retrySessionSynchronization = useCallback(() => {
    setError(null);
    // After a redirect only the stored attempt still knows which way in this was (an X sign-in adding its email retries here).
    const retriedProvider = loginMeasurementRef.current?.provider ?? signupFunnelTracker.pendingLogin()?.provider ?? "unknown";
    loginMeasurementRef.current = signupFunnelTracker.beginLogin(retriedProvider, "retry", toContentLocale(locale));
    if (byUsSession.ownerId === null) {
      attemptedTransitionRef.current = null;
      navigatedTransitionRef.current = null;
      void synchronizeSession();
    } else {
      void byUsSession.retryTransition();
    }
  }, [byUsSession, locale, synchronizeSession]);

  const retryLoginReadiness = useCallback(() => {
    setError(null);
    setReadinessAttempt((attempt) => attempt + 1);
  }, []);

  const restartLogin = useCallback(async () => {
    try {
      await logout();
      byUsSession.resetTransition();
      activeIdentityRef.current = null;
      identityGenerationRef.current += 1;
      loginMeasurementRef.current = null;
      loginMeasurementOwnerRef.current = null;
      signupFunnelTracker.forgetLoginAttempt();
      setError(null);
    } catch {
      setError("로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  }, [byUsSession, logout]);

  const startReauthentication = useCallback(async (provider: "google" | "apple") => {
    if (reauthenticationStartRef.current) return;
    reauthenticationStartRef.current = true;
    setReauthenticationStarting(true);
    setReauthenticationFailed(false);
    const expectedUserId = activeIdentityRef.current;
    const generation = identityGenerationRef.current;
    const measurement = signupFunnelTracker.beginLogin(provider, "reauth", toContentLocale(locale));
    loginMeasurementRef.current = measurement;
    try {
      if (!expectedUserId) throw new StaleLoginIdentityError();
      const token = await withOperationDeadline(getAccessToken(), SDK_OPERATION_TIMEOUT_MS);
      assertCurrentIdentity(expectedUserId, generation);
      if (!token) throw new Error("Missing session");
      const { response, body } = await withRequestDeadline(async (signal) => {
        const response = await fetch("/api/auth/apple/reauth/start", {
          method: "POST", cache: "no-store", signal,
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ provider, returnTo, locale, intent, entity, authIntent }),
        });
        const body = await response.json() as { authorizationUrl?: string };
        return { response, body };
      }, { timeoutMs: SDK_OPERATION_TIMEOUT_MS });
      assertCurrentIdentity(expectedUserId, generation);
      if (!response.ok || !body.authorizationUrl) throw new Error("Reauthentication is unavailable");
      const destination = new URL(body.authorizationUrl);
      const expectedOrigin = provider === "apple" ? "https://appleid.apple.com" : "https://accounts.google.com";
      if (destination.origin !== expectedOrigin) throw new Error("Invalid authentication destination");
      assertCurrentIdentity(expectedUserId, generation);
      window.location.assign(destination.toString());
    } catch (caught) {
      if (caught instanceof StaleLoginIdentityError) return;
      reportRecoveryFailure("login.reauthentication", caught);
      signupFunnelTracker.result(measurement, "failed", "reauthentication", caught instanceof RequestTimeoutError ? "timeout" : "provider_error");
      setReauthenticationFailed(true);
      setError(APPLE_REAUTHENTICATION_REQUIRED);
    } finally {
      reauthenticationStartRef.current = false;
      setReauthenticationStarting(false);
    }
  }, [assertCurrentIdentity, authIntent, entity, getAccessToken, intent, locale, returnTo]);

  const sessionStateError = byUsSession.error ?? error;
  // An X account brings no email. Privy adds one with an emailed code, then the same sign-in continues.
  const xAccountNeedsEmail = sessionStateError === VERIFIED_EMAIL_REQUIRED && privy !== null && privyMethods.email
    && Boolean(user?.linkedAccounts.some((account) => account.type === "twitter_oauth"));
  const emailLinked = Boolean(user?.linkedAccounts.some((account) => account.type === "email"));
  const emailLinkRetriedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!xAccountNeedsEmail || !emailLinked || !privyUserId || emailLinkRetriedRef.current === privyUserId) return;
    emailLinkRetriedRef.current = privyUserId;
    retrySessionSynchronization();
  }, [emailLinked, privyUserId, retrySessionSynchronization, xAccountNeedsEmail]);
  const reauthenticationProviders = byUsSession.reauthenticationProviders;
  // Only in the iOS Instagram app the Google hand-off needs no session check, so a slow check must not replace the
  // sign-in buttons. A started sign-in keeps the usual neutral screen.
  const waitingForSdk = !ready && !authenticated && iosInstagram && !oauthStarting;
  const showsSessionState = (!ready && !waitingForSdk) || authenticated || [
    VERIFIED_EMAIL_REQUIRED,
    APPLE_REAUTHENTICATION_REQUIRED,
    ...(waitingForSdk ? [] : [LOGIN_READINESS_TIMEOUT]),
    SESSION_SYNCHRONIZATION_TIMEOUT,
    SESSION_SYNCHRONIZATION_FAILED,
  ].includes(sessionStateError ?? "");
  const sessionCopy = loginSessionCopy({
    locale,
    ready,
    error: sessionStateError,
  });
  const inAppPrivy = embeddedBrowser && privy;
  // Apps with no working hand-off (X) get the notice in place of a Google link that would do nothing.
  const inXBrowser = embeddedBrowser && isXBrowser(navigator.userAgent);
  const xHandoff = inXBrowser ? landingHandoff(navigator.userAgent, new URL(handoffLoginUrl())) : null;
  const googleHandoff = !inXBrowser && Boolean(inAppPrivy) && planGoogleLogin(navigator.userAgent, handoffLoginUrl(), isStandalone()).kind === "external";
  // Inside another app's browser, email and X are the methods that work there, so they lead; Apple follows and Google
  // goes to the browser. In a regular browser the order is Google, email, X, Apple.
  const methodDisabled = !ready || authenticated || oauthStarting;
  const emailCodeButton = privy && privyMethods.email && (inAppPrivy ? <FanAction variant="primary" className={styles.emailMethod} type="button"
    disabled={methodDisabled} ariaBusy={authenticated || oauthStarting} onClick={() => {
      loginMeasurementRef.current = signupFunnelTracker.beginLogin("email", "provider", toContentLocale(locale));
      privy.openEmailLogin();
    }}>{emailLoginCopy(locale)[0]}</FanAction> : <FanAction className={styles.methodAction} type="button"
    disabled={methodDisabled} ariaBusy={authenticated || oauthStarting} leadingIcon={<Mail />} onClick={() => {
      loginMeasurementRef.current = signupFunnelTracker.beginLogin("email", "provider", toContentLocale(locale));
      privy.openEmailLogin();
    }}>{emailLoginCopy(locale)[0]}</FanAction>);
  const xButton = privy && privyMethods.twitter && <FanAction className={styles.methodAction} type="button"
    disabled={methodDisabled} ariaBusy={authenticated || oauthStarting} leadingIcon={<XMark />}
    onClick={() => startOAuthLogin("twitter")}>
    {locale === "ko" ? "X로 계속하기" : translate(locale, localizedMessages.mcontinueWithX, "Continue with X")}
  </FanAction>;
  const browserHandoffNotice = !authenticated && embeddedBrowser ? (
    <div className={inAppPrivy ? `${styles.browserNotice} ${styles.browserNoticeBelowMethods}` : styles.browserNotice}>
      <InAppBrowserArt />
      {xHandoff?.fallback && xHandoff.method && <Link className={styles.emailButton} href={xHandoff.fallback as Route} onClick={() => { if (xHandoff.method) measureHandoffAttempt("x", xHandoff.method); }} prefetch={false} data-outbound-tracking="off">
        {growthSignupCopy[locale].google}
      </Link>}
      <p className={styles.error} role="status">
        {inAppPrivy
          ? locale === "ko" ? "브라우저에서 열면 Google 로그인도 할 수 있어요." : translate(locale, localizedMessages.mbrowserGoogle, "Open in your browser to sign in with Google.")
          : appleLoginEnabled
          ? locale === "ko" ? "앱 메뉴에서 ‘브라우저에서 열기’를 선택해 Google 로그인을 계속하거나, 아래 ‘Apple로 계속하기’를 눌러 주세요. 또는 로그인 링크를 복사해 Safari나 Chrome에서 열어 주세요." : translate(locale, localizedMessages.mbrowserHandoffApple, "Choose ‘Open in browser’ in the app menu to continue with Google, or tap Continue with Apple below. Or copy the sign-in link and open it in Safari or Chrome.")
          : locale === "ko" ? "앱 메뉴에서 ‘브라우저에서 열기’를 선택해 Google 로그인을 계속해 주세요. 또는 로그인 링크를 복사해 Safari나 Chrome에서 열어 주세요." : translate(locale, localizedMessages.mbrowserHandoff, "Choose ‘Open in browser’ in the app menu to continue with Google. Or copy the sign-in link and open it in Safari or Chrome.")}
      </p>
      <button className={styles.emailButton} type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(handoffLoginUrl());
          setLinkCopyState("copied");
        } catch {
          setLinkCopyState("failed");
        }
      }}>
        {locale === "ko" ? "로그인 링크 복사" : translate(locale, localizedMessages.mbrowserCopy, "Copy sign-in link")}
      </button>
      {linkCopyState !== "idle" && <p className={styles.error} role="status">
        {linkCopyState === "copied"
          ? locale === "ko" ? "링크를 복사했어요. Safari나 Chrome에 붙여넣어 주세요." : translate(locale, localizedMessages.mbrowserCopied, "Link copied. Paste it into Safari or Chrome.")
          : locale === "ko" ? "복사하지 못했어요. 아래 링크를 선택해 직접 복사해 주세요." : translate(locale, localizedMessages.mbrowserCopyFailed, "Couldn't copy the link. Select the link below and copy it manually.")}
      </p>}
      {linkCopyState === "failed" && <label className={styles.browserLink}>
        <span>{locale === "ko" ? "로그인 링크" : translate(locale, localizedMessages.mbrowserLink, "Sign-in link")}</span>
        <input readOnly value={handoffLoginUrl()} onFocus={(event) => event.currentTarget.select()} />
      </label>}
    </div>
  ) : null;

  const sessionState = (
    <div className={styles.sessionContents} data-fan-surface lang={locale}>
      {presentation === "overlay" ? (
        <div className={styles.panelHeader}>
          <button
            ref={closeButtonRef}
            className={styles.closeButton}
            type="button"
            aria-label={locale === "ko" ? "로그인 창 닫기" : translate(locale, localizedMessages.m7c0a77cfcd61, "Close sign-in")}
            onClick={() => router.back()}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div
        id="login-session-heading"
        ref={sessionStateError ? sessionErrorRef : undefined}
        tabIndex={sessionStateError ? -1 : undefined}
      >
        <FanState
          kind={xAccountNeedsEmail ? "info" : sessionStateError ? "error" : "loading"}
          title={xAccountNeedsEmail
            ? locale === "ko" ? "이메일을 확인해 주세요." : translate(locale, localizedMessages.mxEmailStepTitle, "Confirm your email.")
            : sessionCopy.title}
          description={xAccountNeedsEmail
            ? locale === "ko" ? "X 계정에는 이메일이 없어요. 이메일로 받은 코드를 넣으면 이 X 계정으로 가입을 마칠 수 있어요." : translate(locale, localizedMessages.mxEmailRequired, "Your X account has no email. Enter the code we email you to finish joining with this X account.")
            : sessionStateError === APPLE_REAUTHENTICATION_REQUIRED && reauthenticationProviders.length === 0
            ? locale === "ko" ? "연결된 로그인 수단을 사용할 수 없어 현재 이 계정으로 로그인할 수 없어요." : translate(locale, localizedMessages.m69fd6f288ef3, "The linked sign-in methods are unavailable, so this account cannot sign in right now.")
            : sessionStateError === APPLE_REAUTHENTICATION_REQUIRED && (reauthenticationFailed || searchParams.get("reauth") === "failed")
              ? locale === "ko" ? "인증을 완료하지 못했어요. 기존 계정으로 다시 인증해 주세요." : translate(locale, localizedMessages.ma29b99f941ec, "Verification wasn't completed. Please verify with your existing account again.")
            : sessionCopy.description}
          actions={sessionStateError === APPLE_REAUTHENTICATION_REQUIRED ? (
            <>
              {reauthenticationProviders.map((provider) => (
                <FanAction key={provider} variant="neutral" disabled={reauthenticationStarting}
                  aria-busy={reauthenticationStarting} onClick={() => void startReauthentication(provider)}>
                  {locale === "ko" ? `${provider === "google" ? "Google" : "Apple"}로 인증` : translate(locale, localizedMessages.m4bba84b95ff9, "Verify with {0}", [provider === "google" ? "Google" : "Apple"])}
                </FanAction>
              ))}
              {reauthenticationProviders.length === 0 && (
                <FanAction variant="neutral" onClick={restartLogin}>
                  {locale === "ko" ? "다른 계정으로 로그인" : translate(locale, localizedMessages.m65e665466264, "Sign in with another account")}
                </FanAction>
              )}
            </>
          ) : xAccountNeedsEmail && privy ? (
            <>
              <FanAction variant="neutral" onClick={() => privy.openEmailLink()}>{emailLoginCopy(locale)[0]}</FanAction>
              <FanAction variant="text" onClick={restartLogin}>
                {locale === "ko" ? "다른 계정으로 로그인" : translate(locale, localizedMessages.m65e665466264, "Sign in with another account")}
              </FanAction>
            </>
          ) : sessionStateError ? (
            <FanAction
              variant="neutral"
              onClick={sessionStateError === VERIFIED_EMAIL_REQUIRED
                ? restartLogin
                : sessionStateError === LOGIN_READINESS_TIMEOUT
                  ? retryLoginReadiness
                  : retrySessionSynchronization}
            >
              {sessionStateError === VERIFIED_EMAIL_REQUIRED
                ? locale === "ko" ? "다른 계정으로 로그인" : translate(locale, localizedMessages.m65e665466264, "Sign in with another account")
                : sessionStateError === LOGIN_READINESS_TIMEOUT
                  ? locale === "ko" ? "다시 확인" : translate(locale, localizedMessages.m4d9899fc905b, "Check again")
                  : locale === "ko" ? "다시 시도" : translate(locale, localizedMessages.m29ac680649cc, "Try again")}
            </FanAction>
          ) : undefined}
        />
      </div>
      {browserHandoffNotice}
    </div>
  );

  if (showsSessionState) {
    if (presentation === "overlay") {
      const Overlay = mobilePresentation ? BottomSheet : Dialog;
      return (
        <Overlay
          open
          onClose={() => router.back()}
          labelledBy="login-session-heading"
          initialFocusRef={closeButtonRef}
          backdropClassName={styles.modalBackdrop}
          contentClassName={`${styles.panel} ${styles.modalPanel}`}
          closeOnBackdrop
        >
          {sessionState}
        </Overlay>
      );
    }

    return (
      <main className={styles.sessionPage} data-fan-surface lang={locale}>
        {sessionState}
      </main>
    );
  }

  const desktopBackground = getImageProps({
    alt: "",
    src: loginBackground.desktop,
    width: 1536,
    height: 1024,
    quality: 78,
    sizes: "100vw",
  }).props;
  const mobileBackground = getImageProps({
    alt: "",
    src: loginBackground.mobile,
    width: 768,
    height: 1024,
    quality: 76,
    sizes: "100vw",
  }).props;

  const content = (
    <div className={styles.contents} data-fan-surface lang={locale}>
        <div className={styles.panelHeader}>
          <Link className={styles.brand} href={`/?locale=${locale}`} aria-label={locale === "ko" ? "kyaa 홈으로 돌아가기" : translate(locale, localizedMessages.mb2e8e1adc638, "Return to kyaa home")}><Image src="/images/guest-home/kyaa-wordmark.svg" alt="kyaa" width={96} height={46} priority /></Link>
          <div className={presentation === "overlay" ? `${styles.languageSwitch} ${styles.languageSwitchBesideClose}` : styles.languageSwitch}><FanLanguageSwitch locale={locale} compact /></div>
          {presentation === "overlay" && (
            <button
              ref={closeButtonRef}
              className={styles.closeButton}
              type="button"
              aria-label={locale === "ko" ? "로그인 창 닫기" : translate(locale, localizedMessages.m7c0a77cfcd61, "Close sign-in")}
              onClick={() => router.back()}
            >
              <X aria-hidden="true" />
            </button>
          )}
        </div>
        <div className={styles.copy}>
          <h1 id="login-heading">{locale === "ko" ? "최애와 함께한 순간을 기록하세요." : translate(locale, localizedMessages.m25a4dd3e23d7, "Keep a record of moments with your favorites.")}</h1>
        </div>
        {!inAppPrivy && !inXBrowser && <button
          className={styles.googleButton}
          type="button"
          disabled={authenticated || (!ready && !waitingForSdk) || oauthStarting}
          aria-busy={authenticated || oauthStarting}
          onClick={() => startOAuthLogin("google")}
        >
          <GoogleMark />
          <span>{ready || waitingForSdk ? locale === "ko" ? "Google로 계속하기" : translate(locale, localizedMessages.m6655518973dd, "Continue with Google") : locale === "ko" ? "로그인 준비 중" : translate(locale, localizedMessages.mc34b01c121dc, "Preparing sign-in")}</span>
          <ArrowRight />
        </button>}
        {!inAppPrivy && browserHandoffNotice}
        {emailCodeButton}
        {inAppPrivy && inXBrowser && browserHandoffNotice}
        {xButton}
        {cognitoKakaoEnabled && !privy && <button className={styles.googleButton} type="button"
          disabled={!ready || authenticated || oauthStarting}
          aria-busy={authenticated || oauthStarting}
          onClick={() => startOAuthLogin("kakao")}>
          <span>{customSocialContinue("custom:kakao", locale)}</span><ArrowRight />
        </button>}
        {appleLoginEnabled && (
          <button
            className={styles.appleButton}
            type="button"
            disabled={!ready || authenticated || oauthStarting}
            aria-busy={authenticated || oauthStarting}
            onClick={() => startOAuthLogin("apple")}
          >
            <AppleMark />
            <span>{ready ? locale === "ko" ? "Apple로 계속하기" : translate(locale, localizedMessages.m1841b9ffa3a5, "Continue with Apple") : locale === "ko" ? "로그인 준비 중" : translate(locale, localizedMessages.mc34b01c121dc, "Preparing sign-in")}</span>
            <ArrowRight />
          </button>
        )}
        {inAppPrivy && googleHandoff && <FanAction type="button" variant="text" onClick={() => startOAuthLogin("google")}>
          Google · {/Android/i.test(navigator.userAgent) ? "Chrome" : "Safari"} ↗
        </FanAction>}
        {inAppPrivy && !inXBrowser && browserHandoffNotice}
        {!privy && !inXBrowser && <EmailLoginForm locale={locale} disabled={authenticated || oauthStarting} />}
        {loginError && <p ref={errorRef} className={styles.error} role="alert" tabIndex={-1}>{loginError}</p>}
    </div>
  );

  if (presentation === "overlay") {
    const Overlay = mobilePresentation ? BottomSheet : Dialog;
    return (
      <Overlay
        open
        onClose={() => router.back()}
        labelledBy="login-heading"
        initialFocusRef={loginError ? errorRef : closeButtonRef}
        backdropClassName={styles.modalBackdrop}
        contentClassName={`${styles.panel} ${styles.modalPanel}`}
        closeOnBackdrop
      >
        {content}
      </Overlay>
    );
  }

  return (
    <main className={styles.page} data-fan-surface lang={locale}>
      <picture className={styles.background} data-decorative-background>
        <source media="(max-width: 47.999rem)" srcSet={mobileBackground.srcSet} />
        {/* impeccable-disable-next-line broken-image: src is provided by getImageProps */}
        <img {...desktopBackground} alt="" />
      </picture>
      <div className={styles.authStage}>
        <section
          className={styles.gatewayPanel}
          aria-labelledby="login-heading"
          data-login-layout="passport-gateway"
        >
          <div className={styles.passportVisual}>
            <div className={styles.passportArtwork}>
              <Image
                className={styles.passportImage}
                src={passportPreview}
                alt={locale === "ko" ? "펼쳐진 팬 패스포트" : translate(locale, localizedMessages.mab1cb2ccc525, "Open Fan Passport")}
                width={1536}
                height={1024}
                sizes="(min-width: 768px) 390px, 1px"
                priority
              />
            </div>
          </div>
          <div className={styles.loginColumn}>
            {content}
          </div>
        </section>
      </div>
      <FanSiteFooter locale={locale} variant="compact" />
    </main>
  );
}
