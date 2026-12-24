import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { TextEncoder as NodeTextEncoder } from "node:util";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// jsdom's Uint8Array is from another realm than Node's TextEncoder output, which jose refuses (same fix as cognito/verifier.test.ts).
beforeAll(() => { Object.defineProperty(globalThis, "Uint8Array", { configurable: true, value: new NodeTextEncoder().encode("").constructor }); });

import { AuthError } from "../../features/auth/domain/auth-errors";
import { PrivyUnavailableError } from "./privy-unavailable";
import { createPrivyTokenVerifier, PrivyTokenRejectedError } from "./privy-jwks";

afterEach(() => { vi.restoreAllMocks(); });

describe("local Privy token check", () => {
  async function keys() {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256" };
    const sign = (sub = "did:privy:user-1") => new SignJWT({ sid: "s1" }).setProtectedHeader({ alg: "ES256", typ: "JWT", kid: "k1" })
      .setIssuer("privy.io").setAudience("app-1").setSubject(sub).setIssuedAt().setExpirationTime("1h").sign(privateKey);
    return { jwk, sign };
  }

  it("fetches the key set once and keeps the last good set when a refresh fails", async () => {
    const { jwk, sign } = await keys();
    let clock = Date.now();
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ keys: [jwk] })).mockRejectedValue(new Error("privy down"));
    vi.spyOn(console, "info").mockImplementation(() => {});
    const verify = createPrivyTokenVerifier("app-1", { fetcher, now: () => clock });
    await expect(verify(await sign())).resolves.toEqual({ app_id: "app-1", user_id: "did:privy:user-1", session_id: "s1", iat: expect.any(Number) });
    await verify(await sign());
    expect(fetcher).toHaveBeenCalledTimes(1);
    clock += 2 * 60 * 60_000;
    await expect(verify(await sign())).resolves.toMatchObject({ user_id: "did:privy:user-1" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(verify(await sign())).resolves.toMatchObject({ user_id: "did:privy:user-1" });
  });

  it("tries the first key fetch of a process once more before failing the sign-in", async () => {
    const { jwk, sign } = await keys();
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("slow")).mockResolvedValueOnce(Response.json({ keys: [jwk] }));
    vi.spyOn(console, "info").mockImplementation(() => {});
    const verify = createPrivyTokenVerifier("app-1", { fetcher });
    await expect(verify(await sign())).resolves.toMatchObject({ user_id: "did:privy:user-1" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("rejects a token signed by another key or for another app", async () => {
    const { jwk } = await keys();
    const other = await keys();
    vi.spyOn(console, "info").mockImplementation(() => {});
    const verify = createPrivyTokenVerifier("app-1", { fetcher: vi.fn(async () => Response.json({ keys: [jwk] })) });
    await expect(verify(await other.sign())).rejects.toThrow();
    await expect(createPrivyTokenVerifier("app-2", { fetcher: vi.fn(async () => Response.json({ keys: [jwk] })) })(await other.sign())).rejects.toThrow();
  });

  describe("a token that does not verify", () => {
    async function signWith(privateKey: CryptoKey, claims: { exp?: string | number; kid?: string; iat?: number; sid?: string | null } = {}) {
      const jwt = new SignJWT(claims.sid === null ? {} : { sid: claims.sid ?? "s1" })
        .setProtectedHeader({ alg: "ES256", typ: "JWT", kid: claims.kid ?? "k1" })
        .setIssuer("privy.io").setAudience("app-1").setSubject("did:privy:user-1");
      jwt.setIssuedAt(claims.iat);
      return jwt.setExpirationTime(claims.exp ?? "1h").sign(privateKey);
    }
    const rejected = async (promise: Promise<unknown>, reason: string) => {
      const error = await promise.then(() => null, (caught: unknown) => caught);
      expect(error).toBeInstanceOf(PrivyTokenRejectedError);
      expect(error).toBeInstanceOf(AuthError);
      expect(error).toMatchObject({ status: 401, code: "AUTHENTICATION_REQUIRED" });
      expect((error as Error & { cause?: { code?: string } }).cause?.code).toBe(reason);
    };

    it.each([
      ["an expired token", { exp: Math.floor(Date.now() / 1000) - 3600, iat: Math.floor(Date.now() / 1000) - 7200 }, "ERR_JWT_EXPIRED"],
      ["a token without a session", { sid: null }, "ERR_PRIVY_TOKEN_CLAIMS"],
      ["a token issued in the future", { iat: Math.floor(Date.now() / 1000) + 3600, exp: Math.floor(Date.now() / 1000) + 7200 }, "ERR_PRIVY_TOKEN_ISSUED_AT"],
    ])("is a 401 AuthError for %s", async (_name, claims, reason) => {
      const { publicKey, privateKey } = await generateKeyPair("ES256");
      const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256" };
      vi.spyOn(console, "info").mockImplementation(() => {});
      const verify = createPrivyTokenVerifier("app-1", { fetcher: vi.fn(async () => Response.json({ keys: [jwk] })) });
      await rejected(verify(await signWith(privateKey, claims)), reason);
    });

    it("is a 401 AuthError for a wrong signature, a malformed token and a key ID Privy does not publish", async () => {
      const { jwk } = await keys();
      const other = await generateKeyPair("ES256");
      vi.spyOn(console, "info").mockImplementation(() => {});
      const fetcher = vi.fn(async () => Response.json({ keys: [jwk] }));
      const verify = createPrivyTokenVerifier("app-1", { fetcher });
      await rejected(verify(await signWith(other.privateKey)), "ERR_JWS_SIGNATURE_VERIFICATION_FAILED");
      await rejected(verify("not-a-jwt"), "ERR_JWS_INVALID");
      await rejected(verify(await signWith(other.privateKey, { kid: "rotated" })), "ERR_JWKS_NO_MATCHING_KEY");
    });

    it("stays a plain 503-kind failure when the key set cannot be fetched at all", async () => {
      const { sign } = await keys();
      vi.spyOn(console, "info").mockImplementation(() => {});
      const verify = createPrivyTokenVerifier("app-1", { fetcher: vi.fn().mockRejectedValue(new TypeError("fetch failed")) });
      const error = await verify(await sign()).then(() => null, (caught: unknown) => caught);
      expect(error).toBeInstanceOf(PrivyUnavailableError);
      expect(error).not.toBeInstanceOf(AuthError);
    });

    it("stays a 503-kind failure for an unknown key ID while the key refresh is failing", async () => {
      const { jwk } = await keys();
      const other = await generateKeyPair("ES256");
      let clock = Date.now();
      vi.spyOn(console, "info").mockImplementation(() => {});
      const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ keys: [jwk] })).mockRejectedValue(new TypeError("fetch failed"));
      const verify = createPrivyTokenVerifier("app-1", { fetcher, now: () => clock });
      await expect(verify(await signWith(other.privateKey))).rejects.toBeInstanceOf(PrivyTokenRejectedError);
      clock += 2 * 60_000;
      const unknownKid = await signWith(other.privateKey, { kid: "rotated" });
      const error = await verify(unknownKid).then(() => null, (caught: unknown) => caught);
      expect(error).toBeInstanceOf(PrivyUnavailableError);
      expect(error).not.toBeInstanceOf(AuthError);
      // Within the cooldown the failed refresh is still the last word on the key set.
      await expect(verify(unknownKid)).rejects.toBeInstanceOf(PrivyUnavailableError);
    });
  });
});
