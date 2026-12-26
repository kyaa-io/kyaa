import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "../../../../features/auth/domain/auth-errors";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  sync: vi.fn(),
  reportRecoveryFailure: vi.fn(),
  repository: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("../../../../server/config/env", () => ({
  loadServerEnv: () => ({
    GIWA_CHAIN_ID: 91342,
    PRIVY_APP_ID: "privy-app",
    PRIVY_APP_SECRET: "privy-secret-sentinel",
    PRIVY_APP_ENVIRONMENT: "development",
    PRIVY_TEST_ACCOUNT_LOGIN_ENABLED: false,
    PRIVY_APPLE_LOGIN_ENABLED: true,
    SUPABASE_URL: "https://database-secret-sentinel.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-secret-sentinel",
  }),
}));

vi.mock("../../../../server/auth/privy-node-verifier", () => ({
  createPrivyNodeSessionResolver: () => ({ resolve: mocks.resolve }),
}));

vi.mock("../../../../server/auth/supabase-session-sync-repository", () => ({
  createSupabaseSessionSyncRepository: (config: unknown) => { mocks.repository(config); return { sync: mocks.sync }; },
}));

vi.mock("../../../../features/reliability/client/request-deadline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../features/reliability/client/request-deadline")>();
  return { ...actual, reportRecoveryFailure: mocks.reportRecoveryFailure };
});

import { POST } from "./route";

const identity = {
  privyUserId: "did:privy:user",
  verifiedEmail: "fan@example.com",
  googleLinked: false,
};
const wallet = { chainId: 91342, address: "0x0000000000000000000000000000000000000001" };
const profile = { completed: true, nickname: "Fan12" };

function request(body: unknown = { locale: "ko" }) {
  return new Request("https://byus.test/api/auth/session", {
    method: "POST",
    headers: {
      authorization: "Bearer access-token-secret-sentinel",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((onResolve) => { resolve = onResolve; });
  return { promise, resolve };
}

beforeEach(() => {
  mocks.resolve.mockReset().mockResolvedValue({ identity, wallet });
  mocks.sync.mockReset().mockResolvedValue(profile);
  mocks.reportRecoveryFailure.mockReset();
  mocks.repository.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("POST /api/auth/session first touch", () => {
  // ATTRIBUTION-GAP-1128: a sign-up request with nothing on it (no cookie, referrer or app) still carries a line.
  it("always hands the repository a first touch and the acquisition event", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    await POST(request());
    expect(mocks.repository).toHaveBeenCalledWith(expect.objectContaining({ touches: {
      first: expect.objectContaining({ app: "browser", why: "no_cookie" }),
      last: expect.objectContaining({ why: "no_cookie" }),
      handoff: expect.objectContaining({ channel: "direct", landing: "other", unknownReason: "no_cookie" }),
    } }));
  });
});

describe("POST /api/auth/session diagnostics", () => {
  it("preserves the successful session response and emits bounded timing", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ profile });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("vary")).toBe("Authorization");
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]).toEqual([
      "[auth/session] timing",
      expect.objectContaining({
        stage: "complete",
        outcome: "success",
        code: "OK",
        totalMs: expect.any(Number),
        privyMs: expect.any(Number),
        repositoryMs: expect.any(Number),
      }),
    ]);
    expect(JSON.stringify(info.mock.calls)).not.toContain("secret-sentinel");
  });

  it("passes the browser's wallet give-up to the resolver and rejects any other extra field", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);vi.spyOn(console,"error").mockImplementation(() => undefined);
    expect((await POST(request({ locale: "ko", createMissingWallet: true }))).status).toBe(200);
    expect(mocks.resolve).toHaveBeenLastCalledWith("access-token-secret-sentinel", 91342, { createMissingWallet: true });
    expect((await POST(request({ locale: "ko", walletAddress: wallet.address }))).status).toBe(400);
    expect(mocks.resolve).toHaveBeenCalledTimes(1);
  });

  it("answers a deferred request without a wallet and says the wallet is pending", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.stubEnv("SESSION_WALLET_DEFER", "on");
    mocks.resolve.mockResolvedValue({ identity, wallet: null });
    const deferredRequest = request();
    deferredRequest.headers.set("X-Kyaa-Session-Wallet", "deferred");
    const response = await POST(deferredRequest);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ profile, walletPending: true });
    expect(mocks.resolve).toHaveBeenLastCalledWith("access-token-secret-sentinel", 91342, { deferWallet: true });
    expect(mocks.sync).toHaveBeenLastCalledWith(identity, { chainId: 91342, address: null }, "ko");
    vi.unstubAllEnvs();
  });

  it("ignores the header while the switch is off, and a request without it keeps the old exchange", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.stubEnv("SESSION_WALLET_DEFER", "off");
    const deferredRequest = request();
    deferredRequest.headers.set("X-Kyaa-Session-Wallet", "deferred");
    expect((await POST(deferredRequest)).status).toBe(200);
    expect(mocks.resolve).toHaveBeenLastCalledWith("access-token-secret-sentinel", 91342);
    vi.stubEnv("SESSION_WALLET_DEFER", "on");
    const legacy = await POST(request());
    await expect(legacy.json()).resolves.toEqual({ profile });
    expect(mocks.resolve).toHaveBeenLastCalledWith("access-token-secret-sentinel", 91342);
    expect(mocks.sync).toHaveBeenLastCalledWith(identity, wallet, "ko");
    vi.unstubAllEnvs();
  });

  it("returns the authenticated database UUID only for the fan point contract", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const appUserId="71000000-0000-4000-8000-000000000001";
    mocks.sync.mockResolvedValue({...profile,appUserId});
    const optIn=request();optIn.headers.set("X-Kyaa-Reward-Contract","fan-point-v1");
    const response=await POST(optIn);
    expect(response.status).toBe(200);expect(await response.json()).toEqual({profile,appUserId});
    expect(mocks.sync).toHaveBeenLastCalledWith(identity,wallet,"ko",true);
    const legacy=await POST(request());
    expect(await legacy.json()).toEqual({profile});
    expect(mocks.sync).toHaveBeenLastCalledWith(identity,wallet,"ko");
  });
  it("fails closed for an invalid owner returned during opted-in synchronization", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);vi.spyOn(console,"error").mockImplementation(() => undefined);
    mocks.sync.mockResolvedValue({...profile,appUserId:"did:privy:user"});
    const optIn=request();optIn.headers.set("X-Kyaa-Reward-Contract","fan-point-v1");
    const response=await POST(optIn);
    expect(response.status).toBe(503);expect(await response.json()).toEqual({error:{code:"SESSION_SYNC_FAILED"}});
  });
  it("never exposes an owner without authenticated opt-in synchronization", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);vi.spyOn(console,"error").mockImplementation(() => undefined);
    const optIn=request();optIn.headers.set("X-Kyaa-Reward-Contract","fan-point-v1");optIn.headers.delete("authorization");
    const response=await POST(optIn);
    expect(response.status).toBe(401);expect(await response.json()).toEqual({error:{code:"AUTHENTICATION_REQUIRED"}});
    expect(mocks.sync).not.toHaveBeenCalled();
  });
  it("preserves an AuthError response and logs only normalized metadata", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.resolve.mockRejectedValue(
      new AuthError("INVALID_WALLET", 422, "provider-message-secret-sentinel"),
    );

    const response = await POST(request());

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({ error: { code: "INVALID_WALLET" } });
    expect(errorLog).toHaveBeenCalledWith(
      "[auth/session] synchronization failed",
      { name: "AuthError", code: "INVALID_WALLET" },
    );
    expect(info).toHaveBeenCalledWith(
      "[auth/session] timing",
      expect.objectContaining({
        stage: "privy_resolver",
        outcome: "failure",
        code: "INVALID_WALLET",
      }),
    );
    expect(JSON.stringify([...info.mock.calls, ...errorLog.mock.calls])).not.toContain("secret-sentinel");
  });

  it("answers a rejected Privy token with 401, logging only the jose code, and a Privy outage with 503", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const expired = new AuthError("AUTHENTICATION_REQUIRED", 401, "token-message-secret-sentinel");
    expired.cause = Object.assign(new Error("\"exp\" claim timestamp check failed secret-sentinel"), { code: "ERR_JWT_EXPIRED" });
    mocks.resolve.mockRejectedValueOnce(expired);

    const rejected = await POST(request());

    expect(rejected.status).toBe(401);
    await expect(rejected.json()).resolves.toEqual({ error: { code: "AUTHENTICATION_REQUIRED" } });
    expect(errorLog).toHaveBeenCalledWith("[auth/session] synchronization failed",
      { name: "AuthError", code: "AUTHENTICATION_REQUIRED", reason: "ERR_JWT_EXPIRED" });
    expect(info).toHaveBeenCalledWith("[auth/session] timing",
      expect.objectContaining({ stage: "privy_resolver", outcome: "failure", code: "AUTHENTICATION_REQUIRED", reason: "ERR_JWT_EXPIRED" }));
    expect(JSON.stringify([...info.mock.calls, ...errorLog.mock.calls])).not.toContain("secret-sentinel");

    const unavailable = new Error("Privy key set unavailable");
    unavailable.name = "PrivyUnavailableError";
    mocks.resolve.mockRejectedValueOnce(unavailable);
    const outage = await POST(request());
    expect(outage.status).toBe(503);
    await expect(outage.json()).resolves.toEqual({ error: { code: "SESSION_SYNC_FAILED" } });
    expect(errorLog).toHaveBeenLastCalledWith("[auth/session] synchronization failed", { name: "PrivyUnavailableError", code: "SESSION_SYNC_FAILED" });
  });

  it("reports the active repository stage at the outer timeout and ignores late success", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const pendingRepository = deferred<typeof profile>();
    mocks.sync.mockReturnValue(pendingRepository.promise);
    const responsePromise = POST(request());

    await vi.advanceTimersByTimeAsync(30_000);
    const response = await responsePromise;

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: { code: "SESSION_SYNC_FAILED" } });
    expect(info.mock.calls).toEqual([[
      "[auth/session] timing",
      {
        stage: "supabase_repository",
        outcome: "timeout",
        code: "OUTER_TIMEOUT",
        totalMs: 30_000,
        privyMs: 0,
        repositoryMs: 30_000,
      },
    ]]);
    const emittedSnapshot = JSON.stringify(info.mock.calls[0]);

    pendingRepository.resolve(profile);
    await vi.runAllTimersAsync();
    await Promise.resolve();

    expect(info).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(info.mock.calls[0])).toBe(emittedSnapshot);
  });

  it("returns the original error response when recovery and error loggers throw", async () => {
    vi.spyOn(console, "info").mockImplementation(() => { throw new Error("info logger failed"); });
    vi.spyOn(console, "error").mockImplementation(() => { throw new Error("error logger failed"); });
    mocks.reportRecoveryFailure.mockImplementation(() => { throw new Error("recovery logger failed"); });
    mocks.resolve.mockRejectedValue(new AuthError("AUTHENTICATION_REQUIRED", 401, "private"));

    const response = await POST(request());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: { code: "AUTHENTICATION_REQUIRED" } });
  });
});
