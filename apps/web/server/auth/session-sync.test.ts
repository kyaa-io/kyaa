import { describe, expect, it, vi } from "vitest";
import { syncAuthenticatedSession } from "./session-sync";

describe("syncAuthenticatedSession", () => {
  it("persists only a resolver-verified identity and embedded wallet", async () => {
    const resolved = {
      identity: { privyUserId: "did:privy:user-1", providerAccounts: [], verifiedEmail: "biz@sallylab.io", googleLinked: true },
      wallet: { chainId: 91342, address: "0x82162619589cfe3e0dcc58c43dfbf121844f8e9c" },
    };
    const resolver = { resolve: vi.fn().mockResolvedValue(resolved) };
    const profile = { completed: false, nickname: null } as const;
    const repository = { sync: vi.fn().mockResolvedValue(profile) };
    await expect(syncAuthenticatedSession({ authorization: "Bearer token", chainId: 91342, preferredLocale: "en", resolver, repository })).resolves.toEqual(profile);
    expect(resolver.resolve).toHaveBeenCalledWith("token", 91342);
    expect(repository.sync).toHaveBeenCalledWith(resolved.identity, resolved.wallet, "en");
  });

  it("rejects a request without a bearer token before touching storage", async () => {
    const resolver = { resolve: vi.fn() };
    const repository = { sync: vi.fn() };
    await expect(syncAuthenticatedSession({ authorization: "", chainId: 91342, preferredLocale: "ko", resolver, repository }))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED", status: 401 });
    expect(resolver.resolve).not.toHaveBeenCalled();
    expect(repository.sync).not.toHaveBeenCalled();
  });

  it("syncs a member without a wallet when the resolver has none yet, and says so", async () => {
    const identity = { privyUserId: "did:privy:user-1", providerAccounts: [], verifiedEmail: "biz@sallylab.io", googleLinked: true };
    const resolver = { resolve: vi.fn().mockResolvedValue({ identity, wallet: null }) };
    const profile = { completed: false, nickname: null } as const;
    const repository = { sync: vi.fn().mockResolvedValue(profile) };
    await expect(syncAuthenticatedSession({ authorization: "Bearer token", chainId: 91342, preferredLocale: "ko", resolver, repository, deferWallet: true }))
      .resolves.toEqual({ ...profile, walletPending: true });
    expect(resolver.resolve).toHaveBeenCalledWith("token", 91342, { deferWallet: true });
    expect(repository.sync).toHaveBeenCalledWith(identity, { chainId: 91342, address: null }, "ko");
  });

  it("asks the resolver exactly as before when the request did not ask to defer (mobile app, older bundles)", async () => {
    const resolved = { identity: { privyUserId: "did:privy:user-1", providerAccounts: [], verifiedEmail: "a@b.co" }, wallet: { chainId: 91342, address: "0x82162619589cfe3e0dcc58c43dfbf121844f8e9c" } };
    const resolver = { resolve: vi.fn().mockResolvedValue(resolved) };
    const repository = { sync: vi.fn().mockResolvedValue({ completed: true, nickname: "A" }) };
    await expect(syncAuthenticatedSession({ authorization: "Bearer token", chainId: 91342, preferredLocale: "ko", resolver, repository }))
      .resolves.toEqual({ completed: true, nickname: "A" });
    expect(resolver.resolve).toHaveBeenCalledWith("token", 91342);
    await syncAuthenticatedSession({ authorization: "Bearer token", chainId: 91342, preferredLocale: "ko", resolver, repository, createMissingWallet: true });
    expect(resolver.resolve).toHaveBeenLastCalledWith("token", 91342, { createMissingWallet: true });
  });

  it("does not mark a member pending when the deferred request still found the wallet", async () => {
    const resolved = { identity: { privyUserId: "did:privy:user-1", providerAccounts: [], verifiedEmail: "a@b.co" }, wallet: { chainId: 91342, address: "0x82162619589cfe3e0dcc58c43dfbf121844f8e9c" } };
    const resolver = { resolve: vi.fn().mockResolvedValue(resolved) };
    const repository = { sync: vi.fn().mockResolvedValue({ completed: true, nickname: "A" }) };
    await expect(syncAuthenticatedSession({ authorization: "Bearer token", chainId: 91342, preferredLocale: "ko", resolver, repository, deferWallet: true }))
      .resolves.toEqual({ completed: true, nickname: "A" });
    expect(repository.sync).toHaveBeenCalledWith(resolved.identity, resolved.wallet, "ko");
  });
});
