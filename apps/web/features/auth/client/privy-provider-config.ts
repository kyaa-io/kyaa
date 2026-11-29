// The PrivyProvider settings, shared by the island Provider boundary. Standalone: only SDK *types* are imported, so it
// pulls neither the SDK nor a backend nor components/privy-provider.tsx at run time. components/privy-provider.tsx keeps
// its own copy for the direct tree; privy-provider-config.test.tsx holds the two equal (plan-b §0-7).
import type { PrivyClientConfig } from "@privy-io/react-auth";
import { messages as localizedMessages } from "@/i18n/catalogs/components__privy-provider";
import type { AppLocale } from "@/i18n/locales";
import { translate } from "@/i18n/messages";

export type PrivyProviderSettings = {
  locale: AppLocale;
  authProvider: "privy" | "cognito";
  appleLoginEnabled: boolean;
  testAccountLoginEnabled: boolean;
};

export const PRIVY_APP_ID_REQUIRED = "NEXT_PUBLIC_PRIVY_APP_ID is required to initialize kyaa authentication.";

export function privyProviderConfig({ locale, authProvider, appleLoginEnabled, testAccountLoginEnabled }: PrivyProviderSettings): PrivyClientConfig {
  return {
    allowOAuthInEmbeddedBrowsers: false,
    loginMethods: [
      "google",
      ...(appleLoginEnabled ? (["apple"] as const) : []),
      ...(testAccountLoginEnabled ? (["email"] as const) : []),
    ],
    appearance: {
      theme: "light",
      accentColor: "#D11B62",
      logo: "/images/guest-home/kyaa-wordmark.svg",
      landingHeader: locale === "ko" ? "kyaa 시작하기" : translate(locale, localizedMessages.mec65a0eab4d9, "Get started with kyaa"),
      loginMessage: testAccountLoginEnabled
        ? appleLoginEnabled
          ? locale === "ko" ? "Google, Apple 또는 Privy Test Account 이메일로 로그인하세요." : translate(locale, localizedMessages.m9bbd915ffa25, "Sign in with Google, Apple or your Privy Test Account email.")
          : locale === "ko" ? "Google 계정 또는 Privy Test Account 이메일로 로그인하세요." : translate(locale, localizedMessages.m842d64f75fa5, "Sign in with Google or your Privy Test Account email.")
        // Privy's window opens mainly for the email code sign-in (fan Google/Apple/X start headless). Its code screen is
        // English only, so the one line kyaa controls says where the code comes from before the fan leaves for the mail app.
        : locale === "ko" ? "6자리 코드를 privy.io 메일로 보내 드려요. 안 보이면 스팸함을 확인해 주세요." : translate(locale, localizedMessages.mkyaaEmailCodeMail, "We email a 6-digit code from privy.io. If you don't see it, check your spam folder."),
    },
    embeddedWallets: {
      ethereum: { createOnLogin: authProvider === "cognito" ? "off" : "all-users" },
    },
  };
}
