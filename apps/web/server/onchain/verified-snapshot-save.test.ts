import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), abortSignal: vi.fn() }));
vi.mock("../config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "http://localhost", SUPABASE_SERVICE_ROLE_KEY: "test-key" }) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc: mocks.rpc }) }));
import { SNAPSHOT_SAVE_TIMEOUT_MS, publishVerifiedSnapshot } from "./verified-snapshot";
import { onchainConfig } from "./public-config";
import type { PublicOnchainSnapshot } from "./public-types";
const hash = `0x${"1".repeat(64)}`;
function snapshot(): PublicOnchainSnapshot {
  const metrics = { uniqueActiveWallets: 0, actionCounts: {}, passportCredentials: 0, mintedCredentials: 0, lifecycleTransactions: 0, currentActionTransactions: 0 };
  return { version: 2, network: onchainConfig.network, chainId: onchainConfig.chainId, hubAddress: onchainConfig.hubAddress,
    environmentId: onchainConfig.environmentId, schemaUid: onchainConfig.schemaUid, fromBlock: String(onchainConfig.fromBlock),
    blockNumber: "40000000", blockHash: hash, generatedAt: new Date().toISOString(), blockTimestamp: new Date(Date.now() - 1000).toISOString(),
    deployments: onchainConfig.deployments.map(d => ({ ...d, fromBlock: String(d.fromBlock), actionCount: 0 })),
    business: null, businessUnavailableReason: "cross_hub_source_collision", raw: metrics, excludedQaWallets: [...onchainConfig.qaWallets],
    excludedQaActions: 0, historicalActions: 0, actions: [], transactions: [] } as unknown as PublicOnchainSnapshot;
}
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  mocks.rpc.mockReset(); mocks.abortSignal.mockReset();
  mocks.rpc.mockReturnValue({ abortSignal: mocks.abortSignal });
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

it("gives the save call 30 seconds, not the 8 seconds of the role default", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout");
  mocks.abortSignal.mockResolvedValue({ data: "updated", error: null });
  expect(SNAPSHOT_SAVE_TIMEOUT_MS).toBe(30_000);
  expect(await publishVerifiedSnapshot(snapshot(), null)).toBe(true);
  expect(timeout).toHaveBeenCalledWith(30_000);
  expect(timeout).not.toHaveBeenCalledWith(8000);
  expect(warn).not.toHaveBeenCalled();
});

it("logs one line with phase publish and a fixed code when the database ends the save", async () => {
  mocks.abortSignal.mockResolvedValue({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } });
  await expect(publishVerifiedSnapshot(snapshot(), null)).rejects.toThrow("VERIFIED_SNAPSHOT_WRITE_TIMEOUT");
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith("onchain_dashboard_verification", { state: "failed", phase: "publish", elapsedMs: expect.any(Number), code: "VERIFIED_SNAPSHOT_WRITE_TIMEOUT" });
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/canceling statement|0x1111/);
});

it("logs a generic code for other save errors and for an invalid publication, without row content", async () => {
  mocks.abortSignal.mockResolvedValue({ data: null, error: { code: "XX000", message: "private row content" } });
  await expect(publishVerifiedSnapshot(snapshot(), null)).rejects.toThrow("VERIFIED_SNAPSHOT_WRITE_UNAVAILABLE");
  expect(warn).toHaveBeenLastCalledWith("onchain_dashboard_verification", expect.objectContaining({ phase: "publish", code: "VERIFIED_SNAPSHOT_WRITE_UNAVAILABLE" }));
  await expect(publishVerifiedSnapshot({ ...snapshot(), chainId: 1 }, null)).rejects.toThrow();
  expect(warn).toHaveBeenLastCalledWith("onchain_dashboard_verification", expect.objectContaining({ phase: "publish", code: "VERIFIED_SNAPSHOT_INVALID" }));
  mocks.abortSignal.mockRejectedValue(new Error("private row content"));
  await expect(publishVerifiedSnapshot(snapshot(), null)).rejects.toThrow("private row content");
  expect(warn).toHaveBeenLastCalledWith("onchain_dashboard_verification", expect.objectContaining({ phase: "publish", code: "PUBLISH_FAILED" }));
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private row content");
});

it("reports a cancelled run as cancelled", async () => {
  const controller = new AbortController(); controller.abort();
  await expect(publishVerifiedSnapshot(snapshot(), null, controller.signal)).rejects.toThrow();
  expect(warn).toHaveBeenLastCalledWith("onchain_dashboard_verification", expect.objectContaining({ phase: "publish", code: "CANCELLED_OR_TIMEOUT" }));
  expect(mocks.rpc).not.toHaveBeenCalled();
});
