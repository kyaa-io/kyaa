import { cookies } from "next/headers";

import { parseAppLocale } from "@/i18n/locales";
import { MyScreen } from "@/features/my/ui/my-screen";
import { SESSION_COOKIE } from "@/server/auth/cognito/browser-session";
import { EMAIL_BROWSER_COOKIE } from "@/server/auth/cognito/email-browser";
import { FAN_SESSION_COOKIE } from "@/server/auth/fan-session-cookie";

/** 로그인한 브라우저가 가질 수 있는 쿠키. Privy(운영)와 Cognito(DEV)를 모두 본다. */
const SIGN_IN_COOKIES = ["privy-session", "privy-token", SESSION_COOKIE, EMAIL_BROWSER_COOKIE, FAN_SESSION_COOKIE];

export default async function MyPage({
  searchParams,
}: {
  searchParams: Promise<{ locale?: string }>;
}) {
  const locale = parseAppLocale((await searchParams).locale);
  const cookieStore = await cookies();
  return <MyScreen locale={locale} signedOutHint={!SIGN_IN_COOKIES.some((name) => cookieStore.has(name))} />;
}
