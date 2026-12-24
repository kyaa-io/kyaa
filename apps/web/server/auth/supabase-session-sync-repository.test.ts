import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { SupabaseSessionSyncRepository, recordAcquisitionTouch } from "./supabase-session-sync-repository";

const identity = { privyUserId: "did:privy:user-1", providerAccounts: [{ issuer: "https://accounts.google.com" as const, subject: "google-user-1" }], verifiedEmail: "fan@example.com", googleLinked: true };
const wallet = { chainId: 91342, address: "0x82162619589cfe3e0dcc58c43dfbf121844f8e9c" };

describe("SupabaseSessionSyncRepository profile state", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ["ACCOUNT_DELETED", "ACCOUNT_UNAVAILABLE", 403],
    ["FAN_WEB_ACTIVE_ACCOUNT_REQUIRED", "ACCOUNT_UNAVAILABLE", 403],
    ["user disabled", "ACCOUNT_UNAVAILABLE", 403],
    ["VERIFIED_PROVIDER_OWNER_CONFLICT", "IDENTITY_LINK_CONFLICT", 409],
    ["wallet already linked", "WALLET_ALREADY_LINKED", 409],
    ["wallet relink requires review", "WALLET_RELINK_REQUIRES_REVIEW", 409],
  ])("maps identity RPC error %s to %s (%i)", async (message, code, status) => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message } });
    const repository = new SupabaseSessionSyncRepository({ rpc });
    await expect(repository.sync(identity, wallet, "ko")).rejects.toMatchObject({ code, status });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("sends a null wallet address for a member whose wallet is not linked yet", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1", wallet_id: null }], error: null })
      .mockResolvedValueOnce({ data: "ko", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: { completed: false, nickname: null }, error: null });
    await expect(new SupabaseSessionSyncRepository({ rpc }).sync(identity, { chainId: 91342, address: null }, "ko")).resolves.toEqual({ completed: false, nickname: null });
    expect(rpc).toHaveBeenNthCalledWith(1, "sync_privy_identity_with_provider_accounts", expect.objectContaining({ p_wallet_address: null, p_chain_id: 91342 }));
  });

  it("returns profile completion after atomic identity synchronization", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1", wallet_id: "wallet-1" }], error: null })
      .mockResolvedValueOnce({ data: "en", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: { completed: true, nickname: "Fan12" }, error: null });
    const repository = new SupabaseSessionSyncRepository({ rpc });
    await expect(repository.sync(identity, wallet, "en")).resolves.toEqual({ completed: true, nickname: "Fan12" });
    expect(rpc).toHaveBeenNthCalledWith(1, "sync_privy_identity_with_provider_accounts", {
      p_privy_user_id: identity.privyUserId, p_verified_email: identity.verifiedEmail,
      p_wallet_address: wallet.address, p_chain_id: wallet.chainId,
      p_provider_accounts: identity.providerAccounts,
    });
    expect(rpc.mock.calls.filter(([name]) => name.startsWith("sync_privy_identity"))).toHaveLength(1);
    expect(rpc).toHaveBeenNthCalledWith(2, "initialize_owned_preferred_locale", { p_app_user_id: "user-1", p_locale: "en" });
    expect(rpc).toHaveBeenNthCalledWith(3, "sync_owned_google_notification_channel", { p_app_user_id: "user-1", p_privy_user_id: identity.privyUserId, p_verified_email: identity.verifiedEmail, p_google_connected: true });
    expect(rpc).toHaveBeenNthCalledWith(4, "get_owned_user_profile", { p_app_user_id: "user-1" });
  });

  it("sends an explicitly verified empty account list in the same identity RPC", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1" }], error: null })
      .mockResolvedValueOnce({ data: "ko", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: { completed: false, nickname: null }, error: null });
    await new SupabaseSessionSyncRepository({ rpc }).sync({ ...identity, providerAccounts: [] }, wallet, "ko");
    expect(rpc).toHaveBeenNthCalledWith(1, "sync_privy_identity_with_provider_accounts", expect.objectContaining({ p_provider_accounts: [] }));
    expect(rpc.mock.calls.filter(([name]) => name.startsWith("sync_privy_identity"))).toHaveLength(1);
  });

  it("returns the real synchronized DB owner UUID for opted-in session callers", async () => {
    const appUserId="71000000-0000-4000-8000-000000000001";
    const rpc=vi.fn().mockResolvedValueOnce({data:[{app_user_id:appUserId}],error:null})
      .mockResolvedValueOnce({data:"ko",error:null}).mockResolvedValueOnce({data:true,error:null})
      .mockResolvedValueOnce({data:{completed:true,nickname:"Fan12"},error:null});
    const repository=new SupabaseSessionSyncRepository({rpc});
    await expect(repository.sync(identity,wallet,"ko",true)).resolves.toEqual({completed:true,nickname:"Fan12",appUserId});
    expect(rpc).toHaveBeenLastCalledWith("get_owned_user_profile",{p_app_user_id:appUserId});
  });
  it("rejects a non-UUID DB owner before exposing an opted-in identity", async () => {
    const rpc=vi.fn().mockResolvedValue({data:[{app_user_id:"did:privy:user-1"}],error:null});
    await expect(new SupabaseSessionSyncRepository({rpc}).sync(identity,wallet,"ko",true)).rejects.toThrow("invalid owner");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("fails closed when owner identity or profile state is malformed", async () => {
    const malformedOwner = new SupabaseSessionSyncRepository({ rpc: vi.fn().mockResolvedValue({ data: [], error: null }) });
    await expect(malformedOwner.sync(identity, wallet, "ko")).rejects.toThrow("invalid owner");

    const malformedProfile = new SupabaseSessionSyncRepository({ rpc: vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1" }], error: null })
      .mockResolvedValueOnce({ data: "ko", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: { completed: true, nickname: null }, error: null }) });
    await expect(malformedProfile.sync(identity, wallet, "ko")).rejects.toThrow("invalid data");
  });

  it("keeps a valid identity usable when locale initialization is not confirmed", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1" }], error: null })
      .mockResolvedValueOnce({ data: "fr", error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: { completed: true, nickname: "Fan12" }, error: null });
    const repository = new SupabaseSessionSyncRepository({ rpc });

    await expect(repository.sync(identity, wallet, "en")).resolves.toEqual({ completed: true, nickname: "Fan12" });
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it("keeps notification projection failure blocking by default", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1" }], error: null })
      .mockResolvedValueOnce({ data: "ko", error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "unavailable" } });
    const repository = new SupabaseSessionSyncRepository({ rpc });

    await expect(repository.sync(identity, wallet, "ko")).rejects.toThrow("Notification identity projection failed");
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("continues only after an explicit bounded safe-fallback proof", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1" }], error: null })
      .mockResolvedValueOnce({ data: "ko", error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "unavailable" } })
      .mockResolvedValueOnce({ data: { completed: true, nickname: "Fan12" }, error: null });
    const canDeferNotificationSync = vi.fn().mockResolvedValue(true);
    const repository = new SupabaseSessionSyncRepository({ rpc }, { canDeferNotificationSync });

    await expect(repository.sync(identity, wallet, "ko")).resolves.toEqual({ completed: true, nickname: "Fan12" });
    expect(canDeferNotificationSync).toHaveBeenCalledWith("user-1", identity);
  });

  it("fails closed when the safe-fallback proof stalls", async () => {
    vi.useFakeTimers();
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1" }], error: null })
      .mockResolvedValueOnce({ data: "ko", error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "unavailable" } });
    const repository = new SupabaseSessionSyncRepository({ rpc }, {
      canDeferNotificationSync: () => new Promise(() => {}),
    });

    const result = repository.sync(identity, wallet, "ko");
    const rejected = expect(result).rejects.toThrow("Notification identity projection failed");
    await vi.advanceTimersByTimeAsync(20_000);
    await rejected;
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("waits for independent optional projections concurrently without skipping notification safety", async () => {
    vi.useFakeTimers();
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ app_user_id: "user-1" }], error: null })
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce({ data: { completed: true, nickname: "Fan12" }, error: null });
    const repository = new SupabaseSessionSyncRepository({ rpc }, { canDeferNotificationSync: async () => true });
    const result = repository.sync(identity, wallet, "ko");
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(result).resolves.toEqual({ completed: true, nickname: "Fan12" });
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it.each(["denied", "throws", "timeout"])("keeps notification failure closed while locale is pending (%s)", async (fallback) => {
    vi.useFakeTimers();
    const notificationError = new Error("notification failed");
    const rpc = vi.fn((name: string) => {
      if (name === "sync_privy_identity_with_provider_accounts") return Promise.resolve({ data: [{ app_user_id: "user-1" }], error: null });
      if (name === "initialize_owned_preferred_locale") return new Promise<{ data: unknown; error: null }>(() => {});
      if (name === "sync_owned_google_notification_channel") return Promise.reject(notificationError);
      throw new Error("Profile must not be read after an unsafe notification failure");
    });
    const repository = new SupabaseSessionSyncRepository({ rpc }, {
      canDeferNotificationSync: async () => {
        if (fallback === "throws") throw new Error("fallback failed");
        if (fallback === "timeout") return new Promise<boolean>(() => {});
        return false;
      },
    });
    const result = repository.sync(identity, wallet, "ko");
    const rejected = expect(result).rejects.toBe(notificationError);
    await vi.advanceTimersByTimeAsync(0);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      "sync_privy_identity_with_provider_accounts", "initialize_owned_preferred_locale", "sync_owned_google_notification_channel",
    ]);
    await vi.advanceTimersByTimeAsync(2_000);
    await rejected;
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("bounds an identity synchronization RPC that never settles", async () => {
    vi.useFakeTimers();
    const repository = new SupabaseSessionSyncRepository({
      rpc: vi.fn(() => new Promise<{ data: unknown; error: { message?: string } | null }>(() => {})),
    });
    const result = repository.sync(identity, wallet, "ko");
    const rejected = expect(result).rejects.toMatchObject({ name: "RequestTimeoutError" });
    await vi.advanceTimersByTimeAsync(20_000);
    await rejected;
  });
});

describe("recordAcquisitionTouch", () => {
  const touch = { src: "x", med: "kol", cmp: "alina", app: "x" as const, lp: "/s/raffle", at: "2026-11-26T10:00:00.000Z" };

  const handoff = { channel: "kol" as const, landing: "benefit" as const, occurredAt: touch.at, utmSource: "x" };

  it("hands both visits and the acquisition event to the database, which keeps them only for a new account", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    await recordAcquisitionTouch({ rpc }, "user-1", { first: touch, last: touch, handoff });
    expect(rpc).toHaveBeenCalledWith("record_app_user_acquisition_touch", { p_app_user_id: "user-1", p_first: touch, p_last: touch, p_handoff: handoff });
  });

  it("never fails sign-in when recording fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(recordAcquisitionTouch({ rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "down" } }) }, "user-1", { first: touch, last: touch, handoff })).resolves.toBeUndefined();
    await expect(recordAcquisitionTouch({ rpc: vi.fn().mockRejectedValue(new TypeError("fetch failed")) }, "user-1", { first: touch, last: touch, handoff })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith("[fan-flow] recovery required", expect.objectContaining({ stage: "session.acquisition" }));
  });
});
