import "server-only";
import { decodeJwt } from "jose";
import { createClient } from "@/server/data/client";
import { homeFanListUrl, type RankingSeed } from "@/features/rankings/domain/ranking-url";
import type { AppLocale } from "@/i18n/locales";
import { createPrivyNodeAccessVerifier } from "../auth/privy-node-verifier";
import { FAN_SESSION_BEARER, FAN_SESSION_COOKIE, fanSessionKey, fanSessionProofExpired, openFanSession, readFanSessionCookie } from "../auth/fan-session-cookie";
import { cognitoConfig } from "../auth/cognito/config";
import { peekSession, SESSION_COOKIE } from "../auth/cognito/browser-session";
import { EMAIL_BROWSER_COOKIE, peekEmailBrowserAccessToken } from "../auth/cognito/email-browser";
import { COGNITO_TOKEN_PREFIX } from "../auth/cognito/verifier";
import { authorizeFanRequest } from "../fan-auth/fan-auth-gate";
import { createSupabaseFanAuthRepository } from "../fan-auth/supabase-fan-auth-repository";
import { createFanpageDependencies } from "../fanpage/dependencies";
import { loadServerEnv } from "../config/env";
import { createRankingsHandlers, type RankingsDependencies } from "./routes";

/**
 * The signed-in home's fan list, read on the server so it arrives with the page (PERF-HOME-RANK-LOGIN-1201).
 * The member comes from the page request's own sign-in cookie and the rows from the same handler as `GET /api/rankings/home`,
 * so blocked fans, "my rank" and profile references follow the same rules. A signed-out list is never put in the page here:
 * it hides no blocked fan. Anything unknown is null and the browser reads the list as before.
 */
export const HOME_FAN_SEED_DEADLINE_MS = 900;

const PRIVY_TOKEN_COOKIE = "privy-token";
type Provider = "privy" | "cognito";

function cookieValues(cookieHeader: string | null, name: string): string[] {
  return (cookieHeader ?? "").split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`)).map((part) => part.slice(name.length + 1));
}
const signInCookies: Record<Provider, readonly string[]> = {
  cognito: [EMAIL_BROWSER_COOKIE, SESSION_COOKIE],
  privy: [FAN_SESSION_COOKIE, PRIVY_TOKEN_COOKIE],
};

/** The request may be a member's. It says nothing about whether the sign-in is still good. */
export function hasSignInCookie(cookieHeader: string | null, provider: Provider): boolean {
  return signInCookies[provider].some((name) => cookieValues(cookieHeader, name).some(Boolean));
}

export interface HomeFanCredentialDependencies {
  provider: Provider;
  authCookieSecret?: string;
  emailToken(request: Request): Promise<string | null>;
  cognitoToken(request: Request): Promise<string | null>;
  now?: () => number;
}

/** The Authorization value this browser would send, built from its cookies without renewing anything. */
export async function homeFanAuthorization(cookieHeader: string | null, deps: HomeFanCredentialDependencies): Promise<string | null> {
  if (deps.provider === "cognito") {
    const request = new Request("http://home.internal/", { headers: { cookie: cookieHeader ?? "" } });
    // Same order as GET /api/auth/cognito/session: the email sign-in cookie wins.
    const token = cookieValues(cookieHeader, EMAIL_BROWSER_COOKIE).some(Boolean) ? await deps.emailToken(request) : await deps.cognitoToken(request);
    return token ? `Bearer ${token}` : null;
  }
  const privyValues = cookieValues(cookieHeader, PRIVY_TOKEN_COOKIE);
  const privyToken = privyValues.length === 1 && /^[A-Za-z0-9._-]{1,8192}$/.test(privyValues[0]!) ? privyValues[0]! : null;
  const key = fanSessionKey(deps.authCookieSecret);
  const now = (deps.now ?? Date.now)();
  const session = key ? openFanSession(readFanSessionCookie(cookieHeader), key, now) : null;
  if (session && !fanSessionProofExpired(session, now)) {
    if (privyToken) {
      // Two cookies naming two accounts: the browser's own sign-in decides, so the server draws nothing.
      let subject: unknown;
      try { subject = decodeJwt(privyToken).sub; } catch { return null; }
      if (subject !== session.pid) return null;
    }
    return `Bearer ${FAN_SESSION_BEARER}`;
  }
  return privyToken ? `Bearer ${privyToken}` : null;
}

export interface HomeFanSeedDependencies {
  rankings: Omit<RankingsDependencies, "authorize">;
  /** `ownerId` is the id the browser's sign-in knows the member by. */
  authorize(authorization: string | null): Promise<{ appUserId: string; ownerId: string }>;
}

export async function readHomeFanSeed(deps: HomeFanSeedDependencies, locale: AppLocale, authorization: string): Promise<RankingSeed | null> {
  const url = homeFanListUrl(locale);
  let owner: string | null = null;
  const handlers = createRankingsHandlers({ ...deps.rankings, authorize: async (value) => {
    const member = await deps.authorize(value);
    owner = member.ownerId;
    return member;
  } });
  const response = await handlers.home(new Request(`http://home.internal${url}`, { headers: { authorization } }));
  // A rejected token makes the handler answer the signed-out list. Only an answer built for a member may be drawn.
  if (!response.ok || owner === null) return null;
  return { owner, url, body: await response.json() };
}

async function readForRequest(locale: AppLocale, cookieHeader: string | null): Promise<RankingSeed | null> {
  const env = loadServerEnv();
  const authorization = await homeFanAuthorization(cookieHeader, {
    provider: env.AUTH_PROVIDER,
    authCookieSecret: env.AUTH_COOKIE_SECRET,
    emailToken: peekEmailBrowserAccessToken,
    cognitoToken: async (request) => {
      const session = await peekSession(request, cognitoConfig());
      return session ? COGNITO_TOKEN_PREFIX + session.accessToken : null;
    },
  });
  if (!authorization) return null;
  const config = { url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY };
  const database = createClient(config.url, config.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const verifier = createPrivyNodeAccessVerifier({ appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET, appEnvironment: env.PRIVY_APP_ENVIRONMENT,
    testAccountLoginEnabled: env.PRIVY_TEST_ACCOUNT_LOGIN_ENABLED, appleLoginEnabled: env.PRIVY_APPLE_LOGIN_ENABLED }, undefined, { readCookieHeader: async () => cookieHeader });
  const members = createSupabaseFanAuthRepository(config, database);
  const { rpc, unverifiedCreators } = createFanpageDependencies();
  return readHomeFanSeed({
    rankings: { rpc, unverifiedCreators, resolveCreatorId: async () => null, profileRefSecret: env.PRIVY_APP_SECRET, refreshOnRead: process.env.APP_ENV === "dev" },
    authorize: async (value) => {
      let ownerId = "";
      const member = await authorizeFanRequest({ authorization: value, verifier, repository: {
        findUserByPrivyId: (id) => { ownerId = id; return members.findUserByPrivyId(id); },
      } });
      return { ...member, ownerId };
    },
  }, locale, authorization);
}

/** Never rejects. A read slower than the deadline is left behind and the browser reads the list itself. */
export async function loadHomeFanSeed(locale: AppLocale, cookieHeader: string | null, read = readForRequest): Promise<RankingSeed | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = Promise.resolve().then(() => read(locale, cookieHeader));
  pending.catch(() => {});
  try {
    return await Promise.race([pending, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), HOME_FAN_SEED_DEADLINE_MS); })]);
  } catch { return null; } finally { clearTimeout(timer); }
}
