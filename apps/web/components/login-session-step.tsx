"use client";
// What a sign-in still asks of the fan after the server refused it: an email (an X account brings none) or an Apple
// re-check. LoginStepGate draws this in place of the whole route and is its only owner: the session provider does not move
// the fan for these, and LoginPage does not draw them. Everything here comes from the session, not from the address, which
// may still change under it while the page LoginPage left for finishes loading.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import type { Route } from "next";
import { usePageLocale } from "@/components/locale-provider";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { usePrivyBridge } from "@/features/auth/client/privy-bridge";
import { emailLoginCopy } from "@/i18n/catalogs/components__email-login";
import { messages as localizedMessages } from "@/i18n/catalogs/components__login-page";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { additionalLocales, translate } from "@/i18n/messages";
import { untypedRouter } from "@/lib/navigation/untyped";
import { signupFunnelTracker } from "../features/analytics/client/signup-funnel-tracker";
import { RequestTimeoutError, reportRecoveryFailure, withOperationDeadline, withRequestDeadline } from "../features/reliability/client/request-deadline";
import { APPLE_REAUTHENTICATION_REQUIRED, useByUsSession } from "./byus-session-provider";
import { FanAction } from "./fan-ui/fan-action";
import { FanSkeletonPage } from "./fan-ui/fan-skeleton";
import { FanState } from "./fan-ui/fan-state";
import { sanitizeAuthIntentId, sanitizeEntity, sanitizeIntent, sanitizeLocale, sanitizeReturnTo } from "./login-intent";
import styles from "./login-page.module.css";

const SDK_OPERATION_TIMEOUT_MS = 30_000;

function stepCopy(locale: AppLocale, error: string): { title: string; description: string } {
  if (error === APPLE_REAUTHENTICATION_REQUIRED) {
    return ({ ko: { title: "계정을 다시 확인해 주세요.", description: "Apple 계정 연결이 변경되었어요. 기존 계정으로 인증하면 계속할 수 있어요." }, mn: { title: "Бүртгэлээ дахин баталгаажуулна уу.", description: "Таны Apple бүртгэлийн холболт өөрчлөгдсөн байна. Үргэлжлүүлэхийн тулд одоо байгаа бүртгэлээрээ баталгаажуулна уу." }, en: { title: "Verify your account again.", description: "Your Apple account connection has changed. Verify with your existing account to continue." }, ...additionalLocales((translationLocale) => ({ title: localizedMessages.m9bd003de190a[translationLocale], description: localizedMessages.m2962318754ff[translationLocale] })) })[locale];
  }
  return ({ ko: {
        title: "이 계정에서 확인된 이메일을 찾을 수 없어요.",
        description: "로그아웃한 뒤 이메일 공유가 가능한 계정으로 다시 로그인해 주세요.",
      }, mn: {
        title: "Энэ бүртгэлд баталгаажсан имэйл олдсонгүй.",
        description: "Гараад, баталгаажсан имэйлээ хуваалцаж чадах бүртгэлийг сонгоно уу.",
      }, en: {
        title: "We couldn't find a verified email for this account.",
        description: "Log out, then choose an account that can share a verified email.",
      }, ...additionalLocales((translationLocale) => ({
        title: localizedMessages.mf07a6ae0e0e2[translationLocale],
        description: localizedMessages.mb087ac335c7a[translationLocale],
      })) })[locale];
}

export default function LoginSessionStep({ emailRetryRef }: {
  /** The owner whose newly added email already retried the sign-in once. The gate keeps it: this step leaves the screen during the retry. */
  emailRetryRef: MutableRefObject<string | null>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = usePageLocale();
  const { user, logout, getAccessToken: legacyGetAccessToken, getPrivyAccessToken } = useByUsAuth();
  const getAccessToken = getPrivyAccessToken ?? legacyGetAccessToken;
  const privy = usePrivyBridge();
  const session = useByUsSession();
  const error = session.error ?? "";
  const userId = user?.id ?? null;

  // An X account brings no email. Privy adds one with an emailed code, then the same sign-in continues.
  const xAccount = error !== APPLE_REAUTHENTICATION_REQUIRED && privy !== null
    && Boolean(user?.linkedAccounts.some((account) => account.type === "twitter_oauth"));
  const [emailMethod, setEmailMethod] = useState<boolean | null>(null);
  useEffect(() => {
    if (!privy) return;
    let current = true;
    void privy.loginMethodsAvailable().then((methods) => { if (current) setEmailMethod(methods.email); });
    return () => { current = false; };
  }, [privy]);
  const checkingEmailMethod = xAccount && emailMethod === null;
  const xAccountNeedsEmail = xAccount && emailMethod === true;
  const emailLinked = Boolean(user?.linkedAccounts.some((account) => account.type === "email"));
  useEffect(() => {
    if (!xAccountNeedsEmail || !emailLinked || !userId || emailRetryRef.current === userId) return;
    emailRetryRef.current = userId;
    // After a redirect only the stored attempt still knows which way in this was.
    signupFunnelTracker.beginLogin(signupFunnelTracker.pendingLogin()?.provider ?? "unknown", "retry", toContentLocale(locale));
    void session.retryTransition();
  }, [emailLinked, emailRetryRef, locale, session, userId, xAccountNeedsEmail]);

  const restartLogin = useCallback(async () => {
    const loginPath = session.recoveryPath;
    try { await logout(); } catch { return; /* still on this step: the fan can try again */ }
    emailRetryRef.current = null;
    session.resetTransition();
    // On /login the sign-in buttons are already underneath. Anywhere else, open them once.
    if (loginPath && pathname !== "/login") untypedRouter(router).replace(loginPath as Route);
  }, [emailRetryRef, logout, pathname, router, session]);

  // Read once: the page LoginPage left for may still replace this address.
  const [reauthenticationReturnedFailed] = useState(() => searchParams.get("reauth") === "failed");
  const [reauthenticationStarting, setReauthenticationStarting] = useState(false);
  const [reauthenticationFailed, setReauthenticationFailed] = useState(false);
  const reauthenticationStartRef = useRef(false);
  const currentUserRef = useRef(userId);
  const mountedRef = useRef(true);
  useLayoutEffect(() => { currentUserRef.current = userId; }, [userId]);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const startReauthentication = useCallback(async (provider: "google" | "apple") => {
    if (reauthenticationStartRef.current) return;
    reauthenticationStartRef.current = true;
    setReauthenticationStarting(true);
    setReauthenticationFailed(false);
    const expectedUserId = currentUserRef.current;
    const current = () => mountedRef.current && currentUserRef.current === expectedUserId;
    const measurement = signupFunnelTracker.beginLogin(provider, "reauth", toContentLocale(locale));
    try {
      if (!expectedUserId) return;
      const token = await withOperationDeadline(getAccessToken(), SDK_OPERATION_TIMEOUT_MS);
      if (!current()) return;
      if (!token) throw new Error("Missing session");
      const context = new URL(session.recoveryPath ?? "/login", "https://byus.local").searchParams;
      const { response, body } = await withRequestDeadline(async (signal) => {
        const response = await fetch("/api/auth/apple/reauth/start", {
          method: "POST", cache: "no-store", signal,
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({
            provider, returnTo: sanitizeReturnTo(context.get("returnTo")), locale: sanitizeLocale(context.get("locale")),
            intent: sanitizeIntent(context.get("intent")), entity: sanitizeEntity(context.get("entity")),
            authIntent: sanitizeAuthIntentId(context.get("authIntent")),
          }),
        });
        const body = await response.json() as { authorizationUrl?: string };
        return { response, body };
      }, { timeoutMs: SDK_OPERATION_TIMEOUT_MS });
      if (!current()) return;
      if (!response.ok || !body.authorizationUrl) throw new Error("Reauthentication is unavailable");
      const destination = new URL(body.authorizationUrl);
      const expectedOrigin = provider === "apple" ? "https://appleid.apple.com" : "https://accounts.google.com";
      if (destination.origin !== expectedOrigin) throw new Error("Invalid authentication destination");
      window.location.assign(destination.toString());
    } catch (caught) {
      if (!current()) return;
      reportRecoveryFailure("login.reauthentication", caught);
      signupFunnelTracker.result(measurement, "failed", "reauthentication", caught instanceof RequestTimeoutError ? "timeout" : "provider_error");
      setReauthenticationFailed(true);
    } finally {
      reauthenticationStartRef.current = false;
      if (mountedRef.current) setReauthenticationStarting(false);
    }
  }, [getAccessToken, locale, session.recoveryPath]);

  const headingRef = useRef<HTMLDivElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, [error]);

  const reauthentication = error === APPLE_REAUTHENTICATION_REQUIRED;
  const providers = session.reauthenticationProviders;
  const copy = stepCopy(locale, error);
  const otherAccount = locale === "ko" ? "다른 계정으로 로그인" : translate(locale, localizedMessages.m65e665466264, "Log in with another account");

  return (
    <main className={styles.sessionPage} data-fan-surface lang={locale}>
      <div className={styles.sessionContents} data-fan-surface lang={locale}>
        <div id="login-session-heading" className={styles.stepAnnouncement} ref={headingRef} tabIndex={-1}>
          {checkingEmailMethod ? <FanSkeletonPage locale={locale} layout="center" label={locale === "ko" ? "로그인 상태를 연결하고 있어요." : translate(locale, localizedMessages.m91f394c1ddcb, "Finishing login.")} />
            : <FanState
              kind={xAccountNeedsEmail ? "info" : "error"}
              title={xAccountNeedsEmail
                ? locale === "ko" ? "이메일을 확인해 주세요." : translate(locale, localizedMessages.mxEmailStepTitle, "Confirm your email.")
                : copy.title}
              description={xAccountNeedsEmail
                ? locale === "ko" ? "X 계정에는 이메일이 없어요. 이메일로 받은 코드를 넣으면 이 X 계정으로 가입을 마칠 수 있어요." : translate(locale, localizedMessages.mxEmailRequired, "Your X account has no email. Enter the code we email you to finish joining with this X account.")
                : reauthentication && providers.length === 0
                  ? locale === "ko" ? "연결된 로그인 수단을 사용할 수 없어 현재 이 계정으로 로그인할 수 없어요." : translate(locale, localizedMessages.m69fd6f288ef3, "The linked login methods are unavailable, so this account cannot log in right now.")
                  : reauthentication && (reauthenticationFailed || reauthenticationReturnedFailed)
                    ? locale === "ko" ? "인증을 완료하지 못했어요. 기존 계정으로 다시 인증해 주세요." : translate(locale, localizedMessages.ma29b99f941ec, "Verification wasn't completed. Please verify with your existing account again.")
                    : copy.description}
              actions={reauthentication && providers.length > 0 ? providers.map((provider) => (
                <FanAction key={provider} variant="neutral" disabled={reauthenticationStarting}
                  aria-busy={reauthenticationStarting} onClick={() => void startReauthentication(provider)}>
                  {locale === "ko" ? `${provider === "google" ? "Google" : "Apple"}로 인증` : translate(locale, localizedMessages.m4bba84b95ff9, "Verify with {0}", [provider === "google" ? "Google" : "Apple"])}
                </FanAction>
              )) : xAccountNeedsEmail && privy ? (
                <>
                  <FanAction variant="neutral" onClick={() => privy.openEmailLink()}>{emailLoginCopy(locale)[0]}</FanAction>
                  <FanAction variant="text" onClick={() => void restartLogin()}>{otherAccount}</FanAction>
                </>
              ) : <FanAction variant="neutral" onClick={() => void restartLogin()}>{otherAccount}</FanAction>}
            />}
        </div>
      </div>
    </main>
  );
}
