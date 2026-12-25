import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mock = vi.hoisted(() => ({ verify: vi.fn(), mapping: vi.fn() }));
vi.mock("./config", async (original) => ({ ...(await original<typeof import("./config")>()), cognitoConfig: () => ({ issuer: "https://cognito-idp.ap-northeast-2.amazonaws.com/ap-northeast-2_pool", clientId: "client" }) }));
vi.mock("../../config/env", () => ({ loadServerEnv: () => ({ GIWA_CHAIN_ID: 91342 }) }));
vi.mock("./verifier", async (original) => ({ ...(await original<typeof import("./verifier")>()), createCognitoVerifier: () => mock.verify }));
vi.mock("./kyaa-identity", () => ({ resolveKyaaMember: mock.mapping }));
import { resolveCognitoAccess } from "./access";
import { CognitoKeysUnavailable, cognitoDenied } from "./verifier";
import { PrivyUnavailableError } from "../privy-unavailable";
afterEach(() => vi.clearAllMocks());
it("reports unreachable signing keys as an outage, not as a rejected token", async () => {
  mock.verify.mockRejectedValue(new CognitoKeysUnavailable());
  await expect(resolveCognitoAccess("kyaa-cognito:token")).rejects.toBeInstanceOf(PrivyUnavailableError);
});
it("keeps a rejected token a 401", async () => {
  mock.verify.mockRejectedValue(cognitoDenied());
  await expect(resolveCognitoAccess("kyaa-cognito:token")).rejects.toMatchObject({ status: 401 });
});
it("a Bearer Cognito request answers 503 through the fan gate when the keys are down", async () => {
  const { authorizeFanRequest } = await import("../../fan-auth/fan-auth-gate");
  const { createPrivyNodeAccessVerifier } = await import("../privy-node-verifier");
  mock.verify.mockRejectedValue(new CognitoKeysUnavailable());
  const port = { utils: () => ({ auth: () => ({ verifyAccessToken: vi.fn() }) }), users: () => ({ _get: vi.fn() }) };
  const verifier = createPrivyNodeAccessVerifier({ appId: "app", appSecret: "secret", appleLoginEnabled: false }, port as never);
  await expect(authorizeFanRequest({ authorization: "Bearer kyaa-cognito:token", verifier, repository: { findUserByPrivyId: vi.fn() } })).rejects.toMatchObject({ status: 503 });
});
