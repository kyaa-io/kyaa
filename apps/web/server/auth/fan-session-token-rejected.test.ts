import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { TextEncoder as NodeTextEncoder } from "node:util";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The real client refuses to be built in jsdom; the user lookup is never reached by a token that fails to verify.
vi.mock("@privy-io/node", () => ({ PrivyClient: class { users() { return {}; } } }));
// jsdom's Uint8Array is from another realm than Node's TextEncoder output, which jose refuses (same fix as privy-jwks.test.ts).
beforeAll(() => { Object.defineProperty(globalThis, "Uint8Array", { configurable: true, value: new NodeTextEncoder().encode("").constructor }); });

import { AuthError } from "../../features/auth/domain/auth-errors";
import { FAN_SESSION_COOKIE, fanSessionKey, sealFanSession } from "./fan-session-cookie";
import { createFanSessionRoute } from "./fan-session-route";
import { createPrivyNodeAccessVerifier } from "./privy-node-verifier";

const KEY = fanSessionKey(Buffer.alloc(32, 7).toString("base64"))!;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("fan-session sign-in with a Privy token that does not verify", () => {
  it("stays a plain 401 that does not clear the sealed cookie, now that the token check names its rejection", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256" };
    const issued = Math.floor(Date.now() / 1000) - 7200;
    const token = await new SignJWT({ sid: "s1" }).setProtectedHeader({ alg: "ES256", typ: "JWT", kid: "k1" }).setIssuer("privy.io").setAudience("expired-app")
      .setSubject("did:privy:user-1").setIssuedAt(issued).setExpirationTime(issued + 3600).sign(privateKey);
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [jwk] })));
    const verifier = createPrivyNodeAccessVerifier({ appId: "expired-app", appSecret: "secret", appleLoginEnabled: false }, undefined, { sessionKey: KEY, readCookieHeader: async () => null });

    const error = await verifier.resolveFanSession(token).then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(AuthError);

    const route = createFanSessionRoute({
      appOrigin: "https://app.test", key: KEY, resolve: (value) => verifier.resolveFanSession(value), verifyCookie: async () => ({}),
      isPrivileged: async () => false, revokeSessions: async () => {}, repository: { findUserByPrivyId: async () => null } as never,
    });
    const iat = Math.floor(Date.now() / 1000);
    const sealed = sealFanSession({ v: 2, sat: Date.now(), pid: "did:privy:user-1", sid: "s1", uid: "11111111-1111-4111-8111-111111111111", em: "fan@example.com", pa: [], gl: false, apple: null, google: null, iat, exp: iat + 3600 }, KEY);
    const response = await route.POST(new Request("https://app.test/api/auth/fan-session", {
      method: "POST", headers: { origin: "https://app.test", authorization: `Bearer ${token}`, cookie: `${FAN_SESSION_COOKIE}=${sealed}` },
    }));
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
