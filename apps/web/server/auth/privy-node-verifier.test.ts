import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createPrivyNodeAccessVerifier,
  createPrivyNodeSessionResolver,
  extractEmbeddedEvmWallet,
  type PrivyNodeClientPort,
} from "./privy-node-verifier";

describe("@privy-io/node server adapter", () => {
  it("verifies the access token and resolves the same Privy user's Google email", async () => {
    const verifyAccessToken = vi.fn().mockResolvedValue({
      app_id: "app-1",
      user_id: "did:privy:user-1",
    });
    const getUser = vi.fn().mockResolvedValue({
      id: "did:privy:user-1",
      linked_accounts: [
        { type: "google_oauth", email: "old@example.com", verified_at: 10 },
        { type: "google_oauth", email: "fan@example.com", verified_at: 20 },
      ],
    });
    const verifier = createPrivyNodeAccessVerifier(
      { appId: "app-1", appSecret: "secret", appleLoginEnabled: false },
      {
        utils: () => ({ auth: () => ({ verifyAccessToken }) }),
        users: () => ({ _get: getUser }),
      },
    );

    await expect(verifier.verify("access-token")).resolves.toEqual({
      privyUserId: "did:privy:user-1",
      verifiedEmail: "fan@example.com",
      googleLinked: true,
      providerAccounts: [],
    });
    expect(getUser).toHaveBeenCalledWith("did:privy:user-1", { timeout: 2000, maxRetries: 0 });
  });

  it.each([
    ["fan@example.com", "fan@example.com"],
    ["fan.opaque@privaterelay.appleid.com", "fan.opaque@privaterelay.appleid.com"],
  ])("accepts a verified Apple OAuth email, including relay addresses: %s", async (email, expected) => {
    const verifier = createPrivyNodeAccessVerifier({
      appId: "app-1",
      appSecret: "secret",
      appleLoginEnabled: true,
    }, {
      utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:apple-1" }) }) }),
      users: () => ({ _get: vi.fn().mockResolvedValue({
        id: "did:privy:apple-1",
        linked_accounts: [{ type: "apple_oauth", email, verified_at: 20 }],
      }) }),
    });

    await expect(verifier.verify("access-token")).resolves.toEqual({
      privyUserId: "did:privy:apple-1",
      verifiedEmail: expected,
      googleLinked: false,
      providerAccounts: [],
    });
  });

  it("asks Privy once for reads that carry the same token at the same time, and again after that check settles", async () => {
    let release: (value: unknown) => void = () => {};
    const verifyAccessToken = vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:user-1" });
    const getUser = vi.fn().mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const client = { utils: () => ({ auth: () => ({ verifyAccessToken }) }), users: () => ({ _get: getUser }) };
    const config = { appId: "app-1", appSecret: "secret", appleLoginEnabled: false };
    const first = createPrivyNodeAccessVerifier(config, client).verify("token-1");
    const second = createPrivyNodeAccessVerifier(config, client).verify("token-1");
    await vi.waitFor(() => expect(getUser).toHaveBeenCalledTimes(1));
    release({ id: "did:privy:user-1", linked_accounts: [{ type: "google_oauth", email: "fan@example.com", verified_at: 20 }] });
    await expect(first).resolves.toMatchObject({ privyUserId: "did:privy:user-1" });
    await expect(second).resolves.toMatchObject({ privyUserId: "did:privy:user-1" });
    expect(verifyAccessToken).toHaveBeenCalledTimes(1);

    getUser.mockResolvedValueOnce({ id: "did:privy:user-1", linked_accounts: [] });
    await createPrivyNodeAccessVerifier(config, client).verify("token-1");
    expect(verifyAccessToken).toHaveBeenCalledTimes(2);
  });

  it("keeps verified Google ahead of Apple and preserves Google provenance", async () => {
    const verifier = createPrivyNodeAccessVerifier({
      appId: "app-1",
      appSecret: "secret",
      appleLoginEnabled: true,
    }, {
      utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:mixed-1" }) }) }),
      users: () => ({ _get: vi.fn().mockResolvedValue({
        id: "did:privy:mixed-1",
        linked_accounts: [
          { type: "apple_oauth", email: "apple@example.com", verified_at: 30 },
          { type: "google_oauth", email: "google@example.com", verified_at: 10 },
        ],
      }) }),
    });

    await expect(verifier.verify("access-token")).resolves.toEqual({
      privyUserId: "did:privy:mixed-1",
      verifiedEmail: "google@example.com",
      googleLinked: true,
      providerAccounts: [],
    });
  });

  it.each([
    [{ type: "apple_oauth", email: null, verified_at: 20 }, true, "missing email"],
    [{ type: "apple_oauth", email: "fan@example.com" }, true, "unverified email"],
    [{ type: "apple_oauth", email: "fan@example.com", verified_at: 20 }, false, "disabled policy"],
  ])("rejects Apple OAuth with %s when policy enabled=%s (%s)", async (linkedAccount, appleLoginEnabled, _reason) => {
    const verifier = createPrivyNodeAccessVerifier({
      appId: "app-1",
      appSecret: "secret",
      appleLoginEnabled,
    }, {
      utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:apple-1" }) }) }),
      users: () => ({ _get: vi.fn().mockResolvedValue({ id: "did:privy:apple-1", linked_accounts: [linkedAccount] }) }),
    });

    await expect(verifier.verify("access-token")).resolves.toMatchObject({
      verifiedEmail: null,
      googleLinked: false,
      providerAccounts: [],
    });
  });

  it("rejects a provider response whose user does not match the token subject", async () => {
    const verifier = createPrivyNodeAccessVerifier(
      { appId: "app-1", appSecret: "secret", appleLoginEnabled: false },
      {
        utils: () => ({
          auth: () => ({
            verifyAccessToken: vi.fn().mockResolvedValue({
              app_id: "app-1",
              user_id: "did:privy:user-1",
            }),
          }),
        }),
        users: () => ({
          _get: vi.fn().mockResolvedValue({
            id: "did:privy:user-2",
            linked_accounts: [],
          }),
        }),
      },
    );

    await expect(verifier.verify("access-token")).rejects.toThrow(/subject mismatch/i);
  });

  it("accepts only a verified @privy.io email account behind the development Test Account policy", async () => {
    const client = {
      utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:test-1" }) }) }),
      users: () => ({ _get: vi.fn().mockResolvedValue({
        id: "did:privy:test-1",
        linked_accounts: [{ type: "email", address: "test-8129@privy.io", verified_at: 20 }],
      }) }),
    };

    await expect(createPrivyNodeAccessVerifier({
      appId: "app-1",
      appSecret: "secret", appleLoginEnabled: false,
      appEnvironment: "development",
      testAccountLoginEnabled: true,
    }, client).verify("access-token")).resolves.toEqual({
      privyUserId: "did:privy:test-1",
      verifiedEmail: "test-8129@privy.io",
      googleLinked: false,
      providerAccounts: [],
    });
    await expect(createPrivyNodeAccessVerifier({
      appId: "app-1",
      appSecret: "secret", appleLoginEnabled: false,
      appEnvironment: "development",
      testAccountLoginEnabled: false,
    }, client).verify("access-token")).resolves.toEqual({
      privyUserId: "did:privy:test-1",
      verifiedEmail: null,
      googleLinked: false,
      providerAccounts: [],
    });
  });

  it.each([
    [{ type: "email", address: "test-8129@privy.io" }, "unverified account"],
  ])("rejects a %s as a Test Account identity", async (linkedAccount, _reason) => {
    const verifier = createPrivyNodeAccessVerifier({
      appId: "app-1",
      appSecret: "secret", appleLoginEnabled: false,
      appEnvironment: "development",
      testAccountLoginEnabled: true,
    }, {
      utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:test-1" }) }) }),
      users: () => ({ _get: vi.fn().mockResolvedValue({ id: "did:privy:test-1", linked_accounts: [linkedAccount] }) }),
    });
    await expect(verifier.verify("access-token")).resolves.toMatchObject({ verifiedEmail: null });
  });

  it("fails closed if Test Account policy is paired with a production Privy app", async () => {
    const verifier = createPrivyNodeAccessVerifier({
      appId: "app-1",
      appSecret: "secret", appleLoginEnabled: false,
      appEnvironment: "production",
      testAccountLoginEnabled: true,
    }, {
      utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:test-1" }) }) }),
      users: () => ({ _get: vi.fn().mockResolvedValue({
        id: "did:privy:test-1",
        linked_accounts: [{ type: "email", address: "test-8129@privy.io", verified_at: 20 }],
      }) }),
    });
    await expect(verifier.verify("access-token")).rejects.toThrow(/development Privy app/i);
  });

  it("maps a Privy embedded EVM wallet to the configured GIWA chain", () => {
    expect(
      extractEmbeddedEvmWallet(
        {
          id: "did:privy:user-1",
          linked_accounts: [
            {
              type: "wallet",
              chain_type: "ethereum",
              connector_type: "embedded",
              wallet_client: "privy",
              address: "0xEEE82F960476C888950C798C444C1FD92CBBFE50",
            },
          ],
        },
        91342,
      ),
    ).toEqual({
      chainId: 91342,
      address: "0xeee82f960476c888950c798c444c1fd92cbbfe50",
    });
  });

  it("waits for Privy's newly provisioned embedded wallet to become visible", async () => {
    const verifyAccessToken = vi.fn().mockResolvedValue({
      app_id: "app-1",
      user_id: "did:privy:user-1",
    });
    const getUser = vi
      .fn()
      .mockResolvedValueOnce({
        id: "did:privy:user-1",
        linked_accounts: [
          { type: "google_oauth", email: "fan@example.com", verified_at: 20 },
        ],
      })
      .mockResolvedValueOnce({
        id: "did:privy:user-1",
        linked_accounts: [
          { type: "google_oauth", email: "fan@example.com", verified_at: 20 },
          {
            type: "wallet",
            chain_type: "ethereum",
            connector_type: "embedded",
            wallet_client: "privy",
            address: "0xEEE82F960476C888950C798C444C1FD92CBBFE50",
          },
        ],
      });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const resolver = createPrivyNodeSessionResolver(
      { appId: "app-1", appSecret: "secret", appleLoginEnabled: false },
      {
        utils: () => ({ auth: () => ({ verifyAccessToken }) }),
        users: () => ({ _get: getUser }),
      },
      { walletVisibilityAttempts: 2, walletVisibilityDelayMs: 750, sleep },
    );

    await expect(resolver.resolve("access-token", 91342)).resolves.toEqual({
      identity: {
        privyUserId: "did:privy:user-1",
        verifiedEmail: "fan@example.com",
        googleLinked: true,
        providerAccounts: [],
      },
      wallet: {
        chainId: 91342,
        address: "0xeee82f960476c888950c798c444c1fd92cbbfe50",
      },
    });
    expect(getUser).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledOnce();
    expect(sleep).toHaveBeenCalledWith(750);
  });

  it("keeps the default session sync open through a slower wallet propagation window", async () => {
    const withoutWallet = {
      id: "did:privy:user-1",
      linked_accounts: [
        { type: "google_oauth", email: "fan@example.com", verified_at: 20 },
      ],
    };
    const getUser = vi
      .fn()
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce(withoutWallet)
      .mockResolvedValueOnce({
        id: "did:privy:user-1",
        linked_accounts: [
          { type: "google_oauth", email: "fan@example.com", verified_at: 20 },
          {
            type: "wallet",
            chain_type: "ethereum",
            connector_type: "embedded",
            wallet_client: "privy",
            address: "0xEEE82F960476C888950C798C444C1FD92CBBFE50",
          },
        ],
      });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const resolver = createPrivyNodeSessionResolver(
      { appId: "app-1", appSecret: "secret", appleLoginEnabled: false },
      {
        utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:user-1" }) }) }),
        users: () => ({ _get: getUser }),
      },
      { sleep },
    );

    await expect(resolver.resolve("access-token", 91342)).resolves.toMatchObject({
      wallet: { chainId: 91342 },
    });
    expect(getUser).toHaveBeenCalledTimes(10);
    expect(sleep).toHaveBeenCalledTimes(9);
  });
});

const providerWallet = { type: "wallet", chain_type: "ethereum", connector_type: "embedded", wallet_client: "privy", address: `0x${"1".repeat(40)}` };
const providerConfig = { appId: "app-1", appSecret: "secret", appleLoginEnabled: true };
const verifiedProviders = [
  { issuer: "https://accounts.google.com", subject: "google-subject" },
  { issuer: "https://appleid.apple.com", subject: "apple-subject" },
  { issuer: "https://accounts.google.com", subject: "second-google" },
];
it("carries every verified provider subject from the token owner's server record in both access and session identities", async () => {
  const getUser = vi.fn().mockResolvedValue({ id: "did:privy:user-1", linked_accounts: [
    { type: "google_oauth", subject: "google-subject", email: "fan@example.com", verified_at: 20 },
    { type: "apple_oauth", subject: "apple-subject", verified_at: 30 },
    { type: "google_oauth", subject: "second-google", verified_at: 10 },
    providerWallet,
  ] });
  const client = {
    utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:user-1" }) }) }),
    users: () => ({ _get: getUser }),
  };
  await expect(createPrivyNodeAccessVerifier(providerConfig, client).verify("token")).resolves.toMatchObject({ providerAccounts: verifiedProviders });
  await expect(createPrivyNodeSessionResolver(providerConfig, client).resolve("token", 91342)).resolves.toMatchObject({ identity: { providerAccounts: verifiedProviders } });
  expect(getUser).toHaveBeenNthCalledWith(1, "did:privy:user-1", { timeout: 2000, maxRetries: 0 });
  expect(getUser).toHaveBeenNthCalledWith(2, "did:privy:user-1");
});
it.each([
  { type: "google_oauth", subject: "unverified" },
  { type: "apple_oauth", subject: "zero", verified_at: 0 },
  { type: "google_oauth", subject: "nan", verified_at: NaN },
  { type: "apple_oauth", subject: "infinite", verified_at: Infinity },
  { type: "google_oauth", subject: "", verified_at: 20 },
  { type: "apple_oauth", subject: "   ", verified_at: 20 },
  { type: "google_oauth", subject: 123, verified_at: 20 },
  { type: "apple_oauth", subject: "x".repeat(257), verified_at: 20 },
  { type: "email", subject: "email-is-not-provider", verified_at: 20 },
])("does not promote an unverified or malformed provider claim: %j", async (account) => {
  const client = {
    utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:user-1" }) }) }),
    users: () => ({ _get: vi.fn().mockResolvedValue({ id: "did:privy:user-1", linked_accounts: [
      { type: "google_oauth", email: "fan@example.com", verified_at: 10 }, account, providerWallet,
    ] }) }),
  };
  await expect(createPrivyNodeSessionResolver(providerConfig, client).resolve("token", 91342)).resolves.toMatchObject({ identity: { providerAccounts: [] } });
});
it("never carries claims from a different Privy owner into session synchronization", async () => {
  const client = {
    utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:user-1" }) }) }),
    users: () => ({ _get: vi.fn().mockResolvedValue({ id: "did:privy:other", linked_accounts: [
      { type: "google_oauth", subject: "other-subject", email: "fan@example.com", verified_at: 20 }, providerWallet,
    ] }) }),
  };
  await expect(createPrivyNodeSessionResolver(providerConfig, client).resolve("token", 91342)).rejects.toThrow("subject mismatch");
});

describe("verified email trust", () => {
  function verifier(accounts: Array<{ type: string; subject?: string; verified_at?: number; email?: string; address?: string }>, enabled = true) {
    return createPrivyNodeAccessVerifier({ appId: "app-1", appSecret: "secret", appleLoginEnabled: false, appEnvironment: "production", kakaoLoginEnabled: enabled, wechatLoginEnabled: enabled, lineLoginEnabled: enabled, facebookLoginEnabled: enabled, naverLoginEnabled: enabled }, {
      utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:custom" }) }) }),
      users: () => ({ _get: vi.fn().mockResolvedValue({ id: "did:privy:custom", linked_accounts: accounts }) }),
    });
  }
  const email = { type: "email", address: "fan@example.com", verified_at: 10 };
  it.each(["custom:kakao", "custom:wechat", "line_oauth", "custom:facebook", "custom:naver", "twitter_oauth"])("accepts verified OTP on the same %s user", async (type) => {
    await expect(verifier([{ type, subject: "provider-subject", verified_at: 20 }, email]).verify("token"))
      .resolves.toMatchObject({ privyUserId: "did:privy:custom", verifiedEmail: "fan@example.com", providerAccounts: [] });
  });
  it("accepts an email-code sign-in with no other account", async () => {
    await expect(verifier([email]).verify("token")).resolves.toMatchObject({ verifiedEmail: "fan@example.com", googleLinked: false, providerAccounts: [] });
  });
  it("takes the latest verified email-code address", async () => {
    await expect(verifier([email, { type: "email", address: "new@example.com", verified_at: 30 }]).verify("token"))
      .resolves.toMatchObject({ verifiedEmail: "new@example.com" });
  });
  it.each([
    [{ type: "custom:kakao", subject: "s", verified_at: 1, email: "fan@example.com" }],
    [{ type: "twitter_oauth", subject: "s", verified_at: 1 }],
    [{ type: "custom:kakao", subject: "s", verified_at: 1 }, { ...email, verified_at: 0 }],
    [{ type: "line_oauth", subject: "s", verified_at: 1, email: "fan@example.com" }],
    [{ ...email, verified_at: undefined }],
    [{ ...email, verified_at: Infinity }],
    [{ ...email, address: " " }],
    [{ type: "email", address: "test-8129@privy.io", verified_at: 10 }],
  ])("rejects accounts without a verified email-code address: %j", async (...accounts) => {
    await expect(verifier(accounts).verify("token")).resolves.toMatchObject({ verifiedEmail: null });
  });
});

it("uses the same verified custom identity and unchanged wallet during session synchronization", async () => {
  const user = { id: "did:privy:custom", linked_accounts: [
    { type: "custom:wechat", subject: "wechat-subject", verified_at: 10 },
    { type: "email", address: "fan@example.com", verified_at: 10 },
    { type: "wallet", address: "0x1111111111111111111111111111111111111111", chain_type: "ethereum", wallet_client: "privy", connector_type: "embedded" },
  ] };
  const resolver = createPrivyNodeSessionResolver({ appId: "app-1", appSecret: "secret", appleLoginEnabled: false, wechatLoginEnabled: true }, {
    utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: user.id }) }) }),
    users: () => ({ _get: vi.fn().mockResolvedValue(user) }),
  }, { walletVisibilityAttempts: 1 });
  await expect(resolver.resolve("token", 91342)).resolves.toMatchObject({
    identity: { privyUserId: user.id, verifiedEmail: "fan@example.com" },
    wallet: { chainId: 91342, address: "0x1111111111111111111111111111111111111111" },
  });
});

describe("a sign-in whose browser gave up on the wallet", () => {
  const account = { type: "google_oauth", subject: "g", email: "fan@example.com", verified_at: 20 };
  const bare = { id: "did:privy:user-1", linked_accounts: [account] };
  const withWallet = { id: "did:privy:user-1", linked_accounts: [account, providerWallet] };
  const claims = () => ({ auth: () => ({ verifyAccessToken: vi.fn().mockResolvedValue({ app_id: "app-1", user_id: "did:privy:user-1" }) }) });
  const resolverFor = (users: { _get: ReturnType<typeof vi.fn>; pregenerateWallets: ReturnType<typeof vi.fn> }) =>
    createPrivyNodeSessionResolver(providerConfig, { utils: claims, users: () => users as unknown as ReturnType<PrivyNodeClientPort["users"]> }, { sleep: vi.fn().mockResolvedValue(undefined) });

  it("looks briefly for a late wallet, then creates it once on the server", async () => {
    const users = { _get: vi.fn().mockResolvedValue(bare), pregenerateWallets: vi.fn().mockResolvedValue(withWallet) };
    await expect(resolverFor(users).resolve("token", 91342, { createMissingWallet: true }))
      .resolves.toMatchObject({ wallet: { chainId: 91342, address: providerWallet.address } });
    expect(users._get).toHaveBeenCalledTimes(8);
    expect(users.pregenerateWallets).toHaveBeenCalledTimes(1);
    expect(users.pregenerateWallets).toHaveBeenCalledWith("did:privy:user-1", { wallets: [{ chain_type: "ethereum" }] }, { timeout: 12_000, maxRetries: 0 });
  });

  describe("when the member row comes first (deferWallet)", () => {
    it("answers after one lookup with no wallet instead of waiting for it", async () => {
      const users = { _get: vi.fn().mockResolvedValue(bare), pregenerateWallets: vi.fn() };
      const sleep = vi.fn().mockResolvedValue(undefined);
      const resolver = createPrivyNodeSessionResolver(providerConfig, { utils: claims, users: () => users as unknown as ReturnType<PrivyNodeClientPort["users"]> }, { sleep });
      await expect(resolver.resolve("token", 91342, { deferWallet: true })).resolves.toMatchObject({ identity: { privyUserId: "did:privy:user-1" }, wallet: null });
      expect(users._get).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
      expect(users.pregenerateWallets).not.toHaveBeenCalled();
    });

    it("still returns the wallet when the first lookup already shows it", async () => {
      const users = { _get: vi.fn().mockResolvedValue(withWallet), pregenerateWallets: vi.fn() };
      await expect(resolverFor(users).resolve("token", 91342, { deferWallet: true })).resolves.toMatchObject({ wallet: { chainId: 91342, address: providerWallet.address } });
      expect(users._get).toHaveBeenCalledTimes(1);
    });

    it("creates nothing on the server, even when the browser gave up (the later request does)", async () => {
      const users = { _get: vi.fn().mockResolvedValue(bare), pregenerateWallets: vi.fn() };
      await expect(resolverFor(users).resolve("token", 91342, { deferWallet: true, createMissingWallet: true })).resolves.toMatchObject({ wallet: null });
      expect(users.pregenerateWallets).not.toHaveBeenCalled();
    });

    it("still refuses a sign-in without a verified email", async () => {
      const users = { _get: vi.fn().mockResolvedValue({ id: "did:privy:user-1", linked_accounts: [{ type: "twitter_oauth" }] }), pregenerateWallets: vi.fn() };
      await expect(resolverFor(users).resolve("token", 91342, { deferWallet: true })).rejects.toMatchObject({ code: "VERIFIED_EMAIL_REQUIRED" });
    });

    it("still refuses a token for another user", async () => {
      const users = { _get: vi.fn().mockResolvedValue({ ...bare, id: "did:privy:someone-else" }), pregenerateWallets: vi.fn() };
      await expect(resolverFor(users).resolve("token", 91342, { deferWallet: true })).rejects.toThrow("subject mismatch");
    });
  });

  it("never creates a wallet unless the browser said it gave up", async () => {
    const users = { _get: vi.fn().mockResolvedValue(bare), pregenerateWallets: vi.fn() };
    await expect(resolverFor(users).resolve("token", 91342)).rejects.toMatchObject({ code: "INVALID_WALLET" });
    expect(users._get).toHaveBeenCalledTimes(20);
    expect(users.pregenerateWallets).not.toHaveBeenCalled();
  });

  it("uses a wallet that arrived instead of creating another", async () => {
    const users = { _get: vi.fn().mockResolvedValueOnce(bare).mockResolvedValue(withWallet), pregenerateWallets: vi.fn() };
    await expect(resolverFor(users).resolve("token", 91342, { createMissingWallet: true })).resolves.toMatchObject({ wallet: { chainId: 91342 } });
    expect(users.pregenerateWallets).not.toHaveBeenCalled();
  });

  it("creates nothing for a sign-in that has no verified email", async () => {
    const users = { _get: vi.fn().mockResolvedValue({ id: "did:privy:user-1", linked_accounts: [{ type: "twitter_oauth" }] }), pregenerateWallets: vi.fn() };
    await expect(resolverFor(users).resolve("token", 91342, { createMissingWallet: true })).rejects.toMatchObject({ code: "VERIFIED_EMAIL_REQUIRED" });
    expect(users.pregenerateWallets).not.toHaveBeenCalled();
  });

  it.each([
    ["the browser's wallet landed first", withWallet, true],
    ["nothing was created", bare, false],
  ] as const)("reads the user once more when Privy refuses the creation: %s", async (_name, after, passes) => {
    const get = vi.fn().mockResolvedValue(bare);
    const users = { _get: get, pregenerateWallets: vi.fn(async () => { get.mockResolvedValue(after); throw Object.assign(new Error("refused"), { status: 400 }); }) };
    const outcome = resolverFor(users).resolve("token", 91342, { createMissingWallet: true });
    if (passes) await expect(outcome).resolves.toMatchObject({ wallet: { address: providerWallet.address } });
    else await expect(outcome).rejects.toMatchObject({ code: "INVALID_WALLET" });
    expect(users.pregenerateWallets).toHaveBeenCalledTimes(1);
  });
});
