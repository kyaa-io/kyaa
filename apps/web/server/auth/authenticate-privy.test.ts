import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AuthError } from "../../features/auth/domain/auth-errors";
import { authenticatePrivyAccessToken } from "./authenticate-privy";
import { PrivyUnavailableError } from "./privy-unavailable";

describe("authenticatePrivyAccessToken", () => {
  it("requires a bearer token before calling Privy", async () => {
    const verify = vi.fn();

    await expect(authenticatePrivyAccessToken(" ", { verify })).rejects.toMatchObject({
      code: "AUTHENTICATION_REQUIRED",
      status: 401,
    });
    expect(verify).not.toHaveBeenCalled();
  });

  it("returns a canonical identity only after the verifier succeeds", async () => {
    const verify = vi.fn().mockResolvedValue({
      privyUserId: " did:privy:fan-123 ",
      providerAccounts: [],
      verifiedEmail: "Fan@Example.COM",
      googleLinked: true,
    });

    await expect(authenticatePrivyAccessToken("access-token", { verify })).resolves.toEqual({
      privyUserId: "did:privy:fan-123",
      providerAccounts: [],
      verifiedEmail: "fan@example.com",
      googleLinked: true,
    });
  });

  it("maps token verification failure to an opaque 401", async () => {
    const verify = vi.fn().mockRejectedValue(new Error("raw provider detail"));

    const error = await authenticatePrivyAccessToken("bad-token", { verify }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(AuthError);
    expect(error).toMatchObject({ code: "AUTHENTICATION_REQUIRED", status: 401 });
    expect((error as Error).message).not.toContain("raw provider detail");
  });

  it("lets a Privy outage through as it is instead of calling the token bad", async () => {
    const outage = new PrivyUnavailableError();
    const error = await authenticatePrivyAccessToken("good-token", { verify: vi.fn().mockRejectedValue(outage) }).catch((caught: unknown) => caught);
    expect(error).toBe(outage);
    expect(error).not.toBeInstanceOf(AuthError);
  });
});
