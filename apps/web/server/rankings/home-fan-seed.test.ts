import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { AuthError } from "@/features/auth/domain/auth-errors";
import { FAN_SESSION_COOKIE, fanSessionKey, sealFanSession, type FanSession } from "../auth/fan-session-cookie";
import { HOME_FAN_SEED_DEADLINE_MS, hasSignInCookie, homeFanAuthorization, loadHomeFanSeed, readHomeFanSeed, type HomeFanCredentialDependencies } from "./home-fan-seed";

const MEMBER = "11111111-1111-4111-8111-111111111111";
const OWNER = "did:privy:viewer";
const secret = Buffer.alloc(32, 7).toString("base64");
const nowSeconds = () => Math.floor(Date.now() / 1000);
const fanSession = (pid: string): FanSession => ({ v: 2, sat: Date.now() - 1000, pid, sid: "s", uid: MEMBER, em: null, pa: [], gl: false, apple: null, google: null, iat: nowSeconds() - 10, exp: nowSeconds() + 3600 });
const sealed = (pid: string) => `${FAN_SESSION_COOKIE}=${sealFanSession(fanSession(pid), fanSessionKey(secret)!)}`;
const jwt = (sub: string) => `privy-token=${Buffer.from('{"alg":"ES256"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.sig`;

function credentials(provider: "privy" | "cognito"): HomeFanCredentialDependencies {
  return { provider, authCookieSecret: secret, emailToken: vi.fn(async () => "kyaa-email:e"), cognitoToken: vi.fn(async () => "kyaa-cognito:c") };
}

describe("home fan list sign-in cookies", () => {
  it("sees a sign-in cookie of the running provider only", () => {
    expect(hasSignInCookie(null, "cognito")).toBe(false);
    expect(hasSignInCookie("byus_locale=ko; __Host-kyaa-cognito=", "cognito")).toBe(false);
    expect(hasSignInCookie("__Host-kyaa-cognito=abc", "cognito")).toBe(true);
    expect(hasSignInCookie("__Host-kyaa-cognito=abc", "privy")).toBe(false);
    expect(hasSignInCookie("privy-token=a.b.c", "privy")).toBe(true);
    expect(hasSignInCookie(`${FAN_SESSION_COOKIE}=x`, "privy")).toBe(true);
  });

  it("takes the email sign-in first in cognito mode, as the session read does", async () => {
    const deps = credentials("cognito");
    expect(await homeFanAuthorization("__Host-kyaa-cognito=a; __Host-kyaa-email=b", deps)).toBe("Bearer kyaa-email:e");
    expect(deps.cognitoToken).not.toHaveBeenCalled();
    expect(await homeFanAuthorization("__Host-kyaa-cognito=a", deps)).toBe("Bearer kyaa-cognito:c");
    expect(await homeFanAuthorization("__Host-kyaa-cognito=a", { ...deps, cognitoToken: async () => null })).toBeNull();
  });

  it("uses the privy cookies and draws nothing when they name two accounts", async () => {
    const deps = credentials("privy");
    const token = jwt(OWNER).slice("privy-token=".length);
    expect(await homeFanAuthorization(jwt(OWNER), deps)).toBe(`Bearer ${token}`);
    expect(await homeFanAuthorization(sealed(OWNER), deps)).toBe("Bearer kyaa-session");
    expect(await homeFanAuthorization(`${sealed(OWNER)}; ${jwt(OWNER)}`, deps)).toBe("Bearer kyaa-session");
    expect(await homeFanAuthorization(`${sealed("did:privy:other")}; ${jwt(OWNER)}`, deps)).toBeNull();
    expect(await homeFanAuthorization(`${sealed(OWNER)}; privy-token=broken`, deps)).toBeNull();
    // A forged or foreign session cookie is not a sign-in.
    expect(await homeFanAuthorization(`${FAN_SESSION_COOKIE}=AAAA`, deps)).toBeNull();
    expect(await homeFanAuthorization("", deps)).toBeNull();
  });
});

describe("home fan list read for the page", () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const computedAt = new Date().toISOString();
  const answer = { builtDay: today, day: today, computedAt, comparable: false, state: "ready", today, previousDay: null, rows: [{
    rank: 1, score: 5, hearts: 1, points: null, fans: 1, isNew: false, nickname: "A", characterId: "star-pink", tier: null, stage: null, isMe: true, delta: null, favorite: null,
    weekGain: null, dayGain: null, tickets: 0, attendanceDays: 0, posts: 0, profileRef: { kind: "home_ranking", day: today, computedAt, metric: "stamps", rank: 1 },
  }], me: { rank: 1, score: 5, hearts: 1, points: null, inTop: true, delta: null } };
  const rpc = vi.fn();
  const deps = (authorize: () => Promise<{ appUserId: string; ownerId: string }>) => ({
    rankings: { rpc, resolveCreatorId: async () => null, profileRefSecret: "secret" }, authorize,
  });
  beforeEach(() => { rpc.mockReset().mockResolvedValue(answer); });

  it("reads the member's own list through the ranking route and names the member the browser knows", async () => {
    const seed = await readHomeFanSeed(deps(async () => ({ appUserId: MEMBER, ownerId: OWNER })), "ko", "Bearer t");
    expect(rpc).toHaveBeenCalledWith("read_home_fan_ranking_stamps", { p_viewer: MEMBER, p_period: "all", p_limit: 10 });
    expect(seed?.owner).toBe(OWNER);
    expect(seed?.url).toBe("/api/rankings/home?kind=fans&metric=stamps&locale=ko&limit=10");
    const body = seed?.body as { rows: { isMe: boolean; profileRef?: { signature: string } }[]; me: unknown };
    expect(body.rows[0]!.isMe).toBe(true);
    expect(body.rows[0]!.profileRef?.signature).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain(MEMBER);
  });

  it("never hands over the signed-out list when the sign-in is refused", async () => {
    // The route itself answers 200 with the guest list here; that list hides no blocked fan.
    const seed = await readHomeFanSeed(deps(async () => { throw new AuthError("AUTHENTICATION_REQUIRED", 401, "no"); }), "ko", "Bearer old");
    expect(rpc).toHaveBeenCalledWith("read_home_fan_ranking_stamps", { p_viewer: null, p_period: "all", p_limit: 10 });
    expect(seed).toBeNull();
  });

  it("answers null when the list cannot be read", async () => {
    rpc.mockRejectedValue(new Error("database down"));
    expect(await readHomeFanSeed(deps(async () => ({ appUserId: MEMBER, ownerId: OWNER })), "ko", "Bearer t")).toBeNull();
  });

  it("never rejects, and leaves a slow read behind at the deadline", async () => {
    expect(await loadHomeFanSeed("ko", "c", async () => { throw new Error("config"); })).toBeNull();
    vi.useFakeTimers();
    try {
      let fail!: (error: Error) => void;
      const slow = loadHomeFanSeed("ko", "c", () => new Promise((_, reject) => { fail = reject; }));
      await vi.advanceTimersByTimeAsync(HOME_FAN_SEED_DEADLINE_MS);
      expect(await slow).toBeNull();
      fail(new Error("late"));
    } finally { vi.useRealTimers(); }
  });
});
