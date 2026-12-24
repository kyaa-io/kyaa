import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { TextEncoder as NodeTextEncoder } from "node:util";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ usersGet: vi.fn(), sync: vi.fn() }));

vi.mock("server-only", () => ({}));
// Only the user lookup is replaced; the token check, the key set and the route are the real ones.
vi.mock("@privy-io/node", () => ({ PrivyClient: class { users() { return { _get: mocks.usersGet }; } } }));
vi.mock("../../../../server/config/env", () => ({
  loadServerEnv: () => ({
    GIWA_CHAIN_ID: 91342, PRIVY_APP_ID: "app-token-test", PRIVY_APP_SECRET: "privy-secret-sentinel", PRIVY_APP_ENVIRONMENT: "development",
    PRIVY_TEST_ACCOUNT_LOGIN_ENABLED: false, PRIVY_APPLE_LOGIN_ENABLED: false,
    SUPABASE_URL: "https://database-secret-sentinel.invalid", SUPABASE_SERVICE_ROLE_KEY: "service-role-secret-sentinel",
  }),
}));
vi.mock("../../../../server/auth/supabase-session-sync-repository", () => ({
  createSupabaseSessionSyncRepository: () => ({ sync: mocks.sync }),
}));
// jsdom's Uint8Array is from another realm than Node's TextEncoder output, which jose refuses (same fix as privy-jwks.test.ts).
beforeAll(() => { Object.defineProperty(globalThis, "Uint8Array", { configurable: true, value: new NodeTextEncoder().encode("").constructor }); });

const nowSeconds = () => Math.floor(Date.now() / 1000);

describe("POST /api/auth/session with a real Privy token check", () => {
  let privateKey: CryptoKey;
  let jwks: Response;
  const sign = (issuedAt: number, expiresAt: number, kid = "k1") => new SignJWT({ sid: "s1" })
    .setProtectedHeader({ alg: "ES256", typ: "JWT", kid }).setIssuer("privy.io").setAudience("app-token-test")
    .setSubject("did:privy:user-1").setIssuedAt(issuedAt).setExpirationTime(expiresAt).sign(privateKey);
  // The key set is held per process, so each test loads the route (and its key state) afresh.
  const post = async (token: string) => (await import("./route")).POST(new Request("https://byus.test/api/auth/session", {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ locale: "ko" }),
  }));

  beforeEach(async () => {
    vi.resetModules();
    const pair = await generateKeyPair("ES256");
    privateKey = pair.privateKey;
    jwks = Response.json({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" }] });
    mocks.usersGet.mockReset().mockRejectedValue(Object.assign(new Error("privy 500"), { status: 500 }));
    mocks.sync.mockReset();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("answers 401 for an expired token, a forged signature and a malformed token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jwks.clone()));
    const forged = await generateKeyPair("ES256");
    const forgedToken = await new SignJWT({ sid: "s1" }).setProtectedHeader({ alg: "ES256", typ: "JWT", kid: "k1" }).setIssuer("privy.io")
      .setAudience("app-token-test").setSubject("did:privy:user-1").setIssuedAt().setExpirationTime("1h").sign(forged.privateKey);
    for (const token of [await sign(nowSeconds() - 7200, nowSeconds() - 3600), forgedToken, "not-a-jwt", await sign(nowSeconds(), nowSeconds() + 3600, "rotated")]) {
      const response = await post(token);
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: { code: "AUTHENTICATION_REQUIRED" } });
    }
    expect(mocks.usersGet).not.toHaveBeenCalled();
    expect(mocks.sync).not.toHaveBeenCalled();
    const logged = JSON.stringify((console.error as unknown as { mock: { calls: unknown[] } }).mock.calls);
    expect(logged).toContain("ERR_JWT_EXPIRED");
    expect(logged).toContain("ERR_JWS_SIGNATURE_VERIFICATION_FAILED");
    expect(logged).not.toContain("not-a-jwt");
  });

  it("answers 503 when Privy's key set cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    const response = await post(await sign(nowSeconds(), nowSeconds() + 3600));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: { code: "SESSION_SYNC_FAILED" } });
  });

  it("answers 503 when the token is good but Privy's user lookup fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jwks.clone()));
    const response = await post(await sign(nowSeconds(), nowSeconds() + 3600));
    expect(mocks.usersGet).toHaveBeenCalled();
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: { code: "SESSION_SYNC_FAILED" } });
  });
});
