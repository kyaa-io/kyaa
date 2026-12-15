import { finishOnchainWork, runOnchainWork } from "../../../worker/src/onchain-work";
import "server-only";
import { createPublicClient, http } from "viem";
import { readFinalizedActionSnapshot, snapshotClient, type SnapshotLogScan, type VerifiedActionFacts } from "../../../worker/src/action-public-snapshot";
import { projectPublicOnchainSnapshotAsync } from "./public-aggregate";
import { readFinalizedCredentialReplacements, type CredentialReplacementConfig } from "./credential-replacements";
import type { PublicOnchainSnapshot } from "./public-types";

import { dashboardConfigFingerprint, parseDashboardSnapshot, readConfig, dashboardLogConfig, readVerifiedDashboardSnapshot, readStoredActionFacts, publishVerifiedSnapshot, type DashboardSnapshot, type DashboardOnchainResult } from "./verified-snapshot";
export { dashboardConfigFingerprint, parseDashboardSnapshot, dashboardSnapshotSchema, type DashboardSnapshot, type DashboardOnchainResult } from "./verified-snapshot";

function* sanitizeDashboardSteps(source: PublicOnchainSnapshot): Generator<void, DashboardSnapshot> {
  if (!source.business) throw new Error("DASHBOARD_BUSINESS_UNAVAILABLE");
  const transactions = new Set<string>();
  for (const tx of source.transactions) {
    yield;
    if (!tx.qa && tx.origin === "NATIVE") transactions.add(`${tx.hubAddress.toLowerCase()}:${tx.txHash.toLowerCase()}`);
  }
  let candidate: PublicOnchainSnapshot["actions"][number] | undefined;
  let candidateBlock = -1n;
  for (const action of source.actions) {
    yield;
    if (action.qa || !action.current || action.status !== "ACTIVE" || action.origin !== "NATIVE"
      || !transactions.has(`${action.hubAddress.toLowerCase()}:${action.txHash.toLowerCase()}`)) continue;
    const block = BigInt(action.blockNumber);
    if (!candidate || block > candidateBlock || (block === candidateBlock && action.actionId.localeCompare(candidate.actionId) < 0)) {
      candidate = action; candidateBlock = block;
    }
  }
  return parseDashboardSnapshot({ version: 1, configFingerprint: dashboardConfigFingerprint(), network: source.network, chainId: source.chainId,
    verifiedAt: source.generatedAt, blockNumber: source.blockNumber, blockHash: source.blockHash, blockTimestamp: source.blockTimestamp,
    deployments: source.deployments.map(({ label, hubAddress, fromBlock, actionCount, writeStatus }) => ({ label, hubAddress, fromBlock, actionCount, writeStatus })),
    metrics: { uniqueActiveWallets: source.business.uniqueActiveWallets, actionCounts: { ...source.business.actionCounts },
      passportCredentials: source.business.passportCredentials, mintedCredentials: source.business.mintedCredentials,
      lifecycleTransactions: source.business.lifecycleTransactions, currentActionTransactions: source.business.currentActionTransactions },
    proof: candidate ? { txHash: candidate.txHash, blockNumber: candidate.blockNumber, hubAddress: candidate.hubAddress,
      actionId: candidate.actionId, easUid: candidate.easUid, status: candidate.status, current: candidate.current, origin: candidate.origin } : null });
}
export function sanitizeDashboardSnapshot(source: PublicOnchainSnapshot): DashboardSnapshot {
  return finishOnchainWork(sanitizeDashboardSteps(source));
}
// Why the dashboard shows no on-chain figures: one fixed word per kind of failure, nothing from the stored row.
function unavailableReason(error: unknown): string {
  if (error instanceof Error && error.message === "DASHBOARD_READ_UNAVAILABLE") return "read_failed";
  if (error instanceof Error && error.message === "DASHBOARD_SNAPSHOT_INVALID" && typeof error.cause === "string") return error.cause;
  return "invalid";
}
export async function getDashboardOnchainResult(read = readVerifiedDashboardSnapshot): Promise<DashboardOnchainResult> {
  try {
    const stored = await read();
    if (stored === undefined) {
      console.warn("onchain_dashboard_read", { state: "unavailable", reason: "no_row" });
      return { state: "unavailable" };
    }
    const snapshot = parseDashboardSnapshot(stored);
    return { state: "available", data: { asOf: snapshot.verifiedAt, blockTimestamp: snapshot.blockTimestamp, metrics: snapshot.metrics, proof: snapshot.proof } };
  } catch (error) {
    console.warn("onchain_dashboard_read", { state: "unavailable", reason: unavailableReason(error) });
    return { state: "unavailable" };
  }
}
export function createDashboardLogScan(signal: AbortSignal): SnapshotLogScan {
  let nextRequest = 0;
  const client = createPublicClient({ transport: http(dashboardLogConfig.rpcUrl, {
    retryCount: 0, timeout: 15_000, fetchOptions: { signal },
    fetchFn: async (input, init) => {
      const wait = Math.max(0, nextRequest - Date.now());
      nextRequest = Date.now() + wait + dashboardLogConfig.intervalMs;
      if (wait) await new Promise(resolve => setTimeout(resolve, wait));
      signal.throwIfAborted();
      return fetch(input, init);
    },
  }) });
  return { client, chunkBlocks: dashboardLogConfig.chunkBlocks };
}
// Facts verified by this process. They outlive a run that hits its deadline, so a ledger that is too long
// to verify in one run (first run, or after a reorg discarded the published facts) is caught up run by run.
const verifiedFacts: VerifiedActionFacts = new Map();
// Until this process has verified the whole ledger once, another task may be ahead of it: take the facts that task
// published for the actions this process has not verified, so every task catches up from the best progress so far.
let caughtUp = false;
async function verifySnapshot(signal: AbortSignal): Promise<PublicOnchainSnapshot> {
  const started = Date.now();
  let phase = "facts";
  try {
    if (!caughtUp) for (const [key, fact] of await readStoredActionFacts(signal)) if (!verifiedFacts.has(key)) verifiedFacts.set(key, fact);
    phase = "actions";
    const client = snapshotClient(readConfig, signal);
    const logScan = createDashboardLogScan(signal);
    caughtUp = false;
    const source = await readFinalizedActionSnapshot({ ...readConfig, client, logScan, deadlineMs: 420_000, signal, facts: verifiedFacts });
    caughtUp = true;
    const actionsMs = Date.now() - started;
    phase = "replacements";
    const representatives = readConfig.credentialReplacement.deployment
      ? await readFinalizedCredentialReplacements(readConfig as CredentialReplacementConfig, source, client, logScan) : new Map();
    signal.throwIfAborted();
    phase = "projection";
    const projected = await projectPublicOnchainSnapshotAsync(source, new Date(), representatives, signal);
    console.info("onchain_dashboard_verification", { state: "complete", actionsMs, elapsedMs: Date.now() - started, verifiedFacts: verifiedFacts.size });
    return projected;
  } catch (error) {
    console.warn("onchain_dashboard_verification", { state: "failed", phase, elapsedMs: Date.now() - started, verifiedFacts: verifiedFacts.size,
      code: signal.aborted ? "CANCELLED_OR_TIMEOUT" : error instanceof Error && error.message === "Action public snapshot deadline exceeded" ? "ACTION_DEADLINE" : "VERIFICATION_FAILED" });
    throw error;
  }
}
export async function refreshDashboardSnapshot(deps = { verify: verifySnapshot, write: publishVerifiedSnapshot }, externalSignal?: AbortSignal): Promise<{ updated: boolean }> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    const deadline = new Promise<never>((_resolve, reject) => {
      abort = () => { const error = new Error("DASHBOARD_REFRESH_CANCELLED"); controller.abort(error); reject(error); };
      if (externalSignal?.aborted) abort();
      else externalSignal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => { const error = new Error("DASHBOARD_REFRESH_TIMEOUT"); controller.abort(error); reject(error); }, 540_000);
    });
    const work = async () => {
      controller.signal.throwIfAborted();
      const source = await deps.verify(controller.signal);
      controller.signal.throwIfAborted();
      const dashboard = source.business === null ? null : await runOnchainWork(sanitizeDashboardSteps(source), controller.signal);
      return { updated: await deps.write(source, dashboard, controller.signal) };
    };
    return await Promise.race([work(), deadline]);
  } finally {
    clearTimeout(timer);
    if (abort) externalSignal?.removeEventListener("abort", abort);
    controller.abort();
  }
}
