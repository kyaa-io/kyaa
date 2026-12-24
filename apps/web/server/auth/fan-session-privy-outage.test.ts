import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { authorizeFanRequest } from "../fan-auth/fan-auth-gate";
import { createSongSearchHandler } from "../schedules/song-search-route";
import { FAN_SESSION_COOKIE, fanSessionKey } from "./fan-session-cookie";
import { PrivyTokenRejectedError } from "./privy-jwks";
import { createPrivyNodeAccessVerifier } from "./privy-node-verifier";
import { PrivyUnavailableError } from "./privy-unavailable";

// A protected API (song search) behind the real gate and the real Privy verifier, with a Privy token in the Authorization header.
// Only Privy's answers are replaced. Privy failing must read as an outage (503) so the fan stays signed in; a bad token stays 401.
const KEY = fanSessionKey(Buffer.alloc(32, 9).toString("base64"))!;
const UID = "11111111-1111-4111-8111-111111111111";
const claims = { app_id: "app-1", user_id: "did:privy:user-1", session_id: "s1", iat: Math.floor(Date.now() / 1000) };
const privyUser = { id: "did:privy:user-1", linked_accounts: [{ type: "google_oauth", email: "fan@example.com", verified_at: 20, subject: "google-sub" }] };

function setup(privy: { verifyAccessToken: () => Promise<unknown>; getUser?: () => Promise<unknown> }) {
  const client = {
    utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn(privy.verifyAccessToken) }) }),
    users: () => ({ _get: vi.fn(privy.getUser ?? (async () => privyUser)) }),
  } as never;
  const verifier = createPrivyNodeAccessVerifier({ appId: "app-1", appSecret: "secret", appleLoginEnabled: false }, client, { sessionKey: KEY, readCookieHeader: async () => null });
  const repository = { findUserByPrivyId: vi.fn(async () => ({ id: UID, privyUserId: "did:privy:user-1", verifiedEmail: "fan@example.com", status: "active" as const, sessionsValidAfter: null })) };
  const search = vi.fn(async () => []);
  const handler = createSongSearchHandler({ authorize: (authorization) => authorizeFanRequest({ authorization, verifier, repository }), rpc: vi.fn(async () => null), search });
  const get = () => handler(new Request("https://kyaa.io/api/music/search?slug=event&q=IU", { headers: { authorization: "Bearer privy-jwt", cookie: `${FAN_SESSION_COOKIE}=kept` } }));
  return { get, search };
}

afterEach(() => { vi.restoreAllMocks(); });

describe("a protected API with a Privy token", () => {
  it("answers 503 and does not touch the cookie when Privy's key set cannot be fetched", async () => {
    const { get, search } = setup({ verifyAccessToken: async () => { throw new PrivyUnavailableError("Privy key set unavailable"); } });
    const response = await get();
    expect([response.status, response.headers.get("set-cookie")]).toEqual([503, null]);
    expect(search).not.toHaveBeenCalled();
  });

  it("answers 503 and does not touch the cookie when Privy's user lookup answers 5xx", async () => {
    const { get } = setup({ verifyAccessToken: async () => claims, getUser: async () => { throw Object.assign(new Error("Bad gateway"), { status: 502 }); } });
    const response = await get();
    expect([response.status, response.headers.get("set-cookie")]).toEqual([503, null]);
  });

  it("keeps 401 for a token Privy rejects", async () => {
    const { get, search } = setup({ verifyAccessToken: async () => { throw new PrivyTokenRejectedError(new Error("expired")); } });
    const response = await get();
    expect(response.status).toBe(401);
    expect(search).not.toHaveBeenCalled();
  });

  it("answers 200 when Privy is healthy", async () => {
    const { get, search } = setup({ verifyAccessToken: async () => claims });
    expect((await get()).status).toBe(200);
    expect(search).toHaveBeenCalledTimes(1);
  });
});
