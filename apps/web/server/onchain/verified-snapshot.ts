import { finishOnchainWork, runOnchainWork } from "../../../worker/src/onchain-work";
import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/server/data/client";
import { loadServerEnv } from "../config/env";
import { onchainConfig } from "./public-config";
import type { PublicOnchainSnapshot } from "./public-types";
import { verifiedActionFactKey, type VerifiedActionFacts } from "../../../worker/src/action-public-snapshot";

// Same bound as the verifier's ledger cap; transactions add standalone invalidations to one per action.
const MAX_PUBLIC_ACTIONS = 50_000;
const MAX_PUBLIC_TRANSACTIONS = 100_000;
const count = z.number().int().nonnegative().safe();
const integer = z.string().regex(/^(0|[1-9][0-9]*)$/);
const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const timestamp = z.iso.datetime({ offset: true });
const metrics = z.object({ uniqueActiveWallets: count, actionCounts: z.record(z.string().regex(/^[0-9]+$/), count), passportCredentials: count,
  mintedCredentials: count, lifecycleTransactions: count, currentActionTransactions: count }).strict();
const proof = z.object({ txHash: hash, blockNumber: integer, hubAddress: address, actionId: hash, easUid: hash,
  status: z.literal("ACTIVE"), current: z.literal(true), origin: z.literal("NATIVE") }).strict();
export const dashboardSnapshotSchema = z.object({
  version: z.literal(1), configFingerprint: z.string().regex(/^[a-f0-9]{64}$/), network: z.string().min(1), chainId: count,
  verifiedAt: timestamp, blockNumber: integer, blockHash: hash, blockTimestamp: timestamp,
  deployments: z.array(z.object({ label: z.string(), hubAddress: address, fromBlock: integer, actionCount: count,
    writeStatus: z.enum(["historical", "current", "pending_activation"]) }).strict()), metrics, proof: proof.nullable(),
}).strict();
export type DashboardSnapshot = z.infer<typeof dashboardSnapshotSchema>;
export type DashboardOnchainResult = { state: "unavailable" } | { state: "available"; data: {
  asOf: string; blockTimestamp: string; metrics: DashboardSnapshot["metrics"]; proof: DashboardSnapshot["proof"];
} };
export const readConfig = { ...onchainConfig, rpcUrl: process.env.GIWA_PUBLIC_READ_RPC_URL?.trim() || onchainConfig.rpcUrl };
export const dashboardLogConfig = { rpcUrl: onchainConfig.rpcUrl, chunkBlocks: 10_000n, intervalMs: 125 };
// Match the public cache namespace and every verification/exclusion input, including RPC scope.
export function dashboardConfigFingerprint(config: unknown = readConfig): string {
  return createHash("sha256").update(JSON.stringify({ verifierVersion: "kyaa-verified-onchain-v9-reused-finalized-facts", config, dashboardLogConfig },
    (_key, value: unknown) => typeof value === "bigint" ? value.toString() : value)).digest("hex");
}
export function parseDashboardSnapshot(value: unknown, now = Date.now()): DashboardSnapshot {
  const snapshot = dashboardSnapshotSchema.parse(value);
  const verifiedAt = Date.parse(snapshot.verifiedAt), blockTime = Date.parse(snapshot.blockTimestamp);
  if (snapshot.configFingerprint !== dashboardConfigFingerprint() || snapshot.chainId !== readConfig.chainId || snapshot.network !== readConfig.network
    || verifiedAt > now || now - verifiedAt > 15 * 60_000 || blockTime > verifiedAt
    || (snapshot.proof && (BigInt(snapshot.proof.blockNumber) > BigInt(snapshot.blockNumber)
      || !snapshot.deployments.some((deployment) => deployment.hubAddress.toLowerCase() === snapshot.proof!.hubAddress.toLowerCase())))) {
    throw new Error("DASHBOARD_SNAPSHOT_INVALID", { cause: snapshot.configFingerprint !== dashboardConfigFingerprint() ? "fingerprint_mismatch"
      : verifiedAt > now || now - verifiedAt > 15 * 60_000 ? "outside_15_minutes" : "mismatch" });
  }
  return snapshot;
}
const deployment = z.object({ label: z.string(), hubAddress: address, fromBlock: integer, actionCount: count,
  writeStatus: z.enum(["historical", "current", "pending_activation"]) }).strict();
const representative = z.object({ nftContract: address, tokenId: integer, owner: address, issuanceKey: hash, metadataHash: hash,
  migration: z.object({ migratorAddress: address, batchId: hash, txHash: hash, blockNumber: integer, sourceHub: address,
    sourceActionId: hash, minted: z.boolean() }).strict() }).strict();
const fullSnapshotSchema = z.object({
  version: z.literal(2), network: z.string(), chainId: count, hubAddress: address, environmentId: hash, schemaUid: hash,
  fromBlock: integer, blockNumber: integer, blockHash: hash, blockTimestamp: timestamp, generatedAt: timestamp,
  deployments: z.array(deployment), business: metrics.nullable(), businessUnavailableReason: z.literal("cross_hub_source_collision").optional(),
  raw: metrics, excludedQaWallets: z.array(address), excludedQaActions: count, historicalActions: count,
  actions: z.array(z.object({ actionId: hash, occurrenceId: hash, sourceOccurrence: hash, revision: count, actionCode: z.number().int().min(1).max(12),
    wallet: address, creatorId: hash, campaignId: hash, occurredDay: count, easUid: hash, txHash: hash, blockNumber: integer,
    hubAddress: address, environmentId: hash, sourceDeployment: z.string(), status: z.enum(["ACTIVE", "INVALIDATED"]),
    current: z.boolean(), qa: z.boolean(), origin: z.enum(["NATIVE", "HISTORICAL"]),
    credentials: z.array(z.object({ kind: z.number().int().min(0).max(2), nftContract: address, tokenId: integer,
      linkOrigin: z.number().int().min(0).max(1), representativeAsset: representative.optional() }).strict()),
    facts: z.object({ digest: hash, bindingVersion: count }).strict().optional() }).strict()).max(MAX_PUBLIC_ACTIONS),
  transactions: z.array(z.object({ txHash: hash, blockNumber: integer, hubAddress: address,
    kind: z.enum(["record", "invalidate", "correct"]), qa: z.boolean(), origin: z.enum(["NATIVE", "HISTORICAL"]) }).strict()).max(MAX_PUBLIC_TRANSACTIONS),
}).strict();
const verifiedSchema = z.object({ configFingerprint: z.string().regex(/^[a-f0-9]{64}$/), snapshot: fullSnapshotSchema }).strict();
// Validate array bounds first, then the identical element schemas in bounded steps.
const deferredVerifiedSchema = verifiedSchema.extend({ snapshot: fullSnapshotSchema.extend({
  actions: z.array(z.unknown()).max(MAX_PUBLIC_ACTIONS), transactions: z.array(z.unknown()).max(MAX_PUBLIC_TRANSACTIONS),
}) });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const lower = (value: string) => value.toLowerCase();
function* parseVerifiedSnapshotSteps(value: unknown, now: number): Generator<void, PublicOnchainSnapshot> {
  const parsed = deferredVerifiedSchema.parse(value);
  const snapshot: z.infer<typeof fullSnapshotSchema> = { ...parsed.snapshot, actions: [], transactions: [] };
  for (const action of parsed.snapshot.actions) { yield; snapshot.actions.push(fullSnapshotSchema.shape.actions.element.parse(action)); }
  for (const transaction of parsed.snapshot.transactions) { yield; snapshot.transactions.push(fullSnapshotSchema.shape.transactions.element.parse(transaction)); }
  const verifiedAt = Date.parse(snapshot.generatedAt), blockTime = Date.parse(snapshot.blockTimestamp);
  if (parsed.configFingerprint !== dashboardConfigFingerprint() || verifiedAt > now || now - verifiedAt > 15 * 60_000 || blockTime > verifiedAt
    || snapshot.network !== readConfig.network || snapshot.chainId !== readConfig.chainId || lower(snapshot.hubAddress) !== lower(readConfig.hubAddress)
    || lower(snapshot.environmentId) !== lower(readConfig.environmentId) || lower(snapshot.schemaUid) !== lower(readConfig.schemaUid)
    || snapshot.fromBlock !== String(readConfig.fromBlock) || BigInt(snapshot.blockNumber) < BigInt(snapshot.fromBlock)
    || !same(snapshot.excludedQaWallets.map(lower), readConfig.qaWallets.map(lower))
    || snapshot.deployments.length !== readConfig.deployments.length
    || snapshot.deployments.some((entry, index) => { const expected = readConfig.deployments[index];
      return entry.label !== expected.label || lower(entry.hubAddress) !== lower(expected.hubAddress) || entry.fromBlock !== String(expected.fromBlock)
        || entry.writeStatus !== expected.writeStatus || BigInt(entry.fromBlock) > BigInt(snapshot.blockNumber); })
    || (snapshot.business === null) !== (snapshot.businessUnavailableReason === "cross_hub_source_collision")) throw new Error("VERIFIED_SNAPSHOT_INVALID");
  const hubs = new Map(snapshot.deployments.map(entry => [lower(entry.hubAddress), entry]));
  const assets = new Map<number, Set<string>>();
  for (const binding of Object.values(readConfig.assetBindings)) for (const [kind, asset] of Object.entries(binding)) {
    const allowed = assets.get(Number(kind)) ?? new Set<string>(); allowed.add(lower(asset)); assets.set(Number(kind), allowed);
  }
  const qaSources = new Set(snapshot.actions.filter(action => readConfig.qaWallets.some(wallet => lower(wallet) === lower(action.wallet))).map(action => lower(action.sourceOccurrence)));
  for (const action of snapshot.actions) {
    yield;
    const hub = hubs.get(lower(action.hubAddress));
    if (!hub || action.sourceDeployment !== hub.label || action.environmentId !== snapshot.environmentId
      || BigInt(action.blockNumber) < BigInt(hub.fromBlock) || BigInt(action.blockNumber) > BigInt(snapshot.blockNumber)
      || action.qa !== qaSources.has(lower(action.sourceOccurrence))
      || action.credentials.some(credential => !assets.get(credential.kind)?.has(lower(credential.nftContract))
        || (credential.representativeAsset && (!assets.get(credential.kind)?.has(lower(credential.representativeAsset.nftContract))
          || lower(credential.representativeAsset.migration.migratorAddress) !== lower(readConfig.credentialReplacement.deployment?.address ?? "")
          || BigInt(credential.representativeAsset.migration.blockNumber) > BigInt(snapshot.blockNumber))))) throw new Error("VERIFIED_SNAPSHOT_ACTION_INVALID");
  }
  for (const transaction of snapshot.transactions) {
    yield;
    const hub = hubs.get(lower(transaction.hubAddress));
    if (!hub || BigInt(transaction.blockNumber) < BigInt(hub.fromBlock) || BigInt(transaction.blockNumber) > BigInt(snapshot.blockNumber)) throw new Error("VERIFIED_SNAPSHOT_TRANSACTION_INVALID");
  }
  if (snapshot.deployments.some(entry => entry.actionCount !== snapshot.actions.filter(action => lower(action.hubAddress) === lower(entry.hubAddress)).length)
    || snapshot.excludedQaActions !== qaSources.size
    || snapshot.historicalActions > snapshot.actions.filter(action => action.origin === "HISTORICAL").length) throw new Error("VERIFIED_SNAPSHOT_COUNTS_INVALID");
  return snapshot;
}
type Publication = { publicPayload: z.infer<typeof verifiedSchema>; dashboardPayload: DashboardSnapshot | null };
function* validatePublicationSteps(source: PublicOnchainSnapshot, dashboard: unknown): Generator<void, Publication> {
  const publicPayload = { configFingerprint: dashboardConfigFingerprint(), snapshot: source };
  const snapshot = yield* parseVerifiedSnapshotSteps(publicPayload, Date.now());
  if (snapshot.business === null) {
    if (dashboard !== null) throw new Error("VERIFIED_SNAPSHOT_PROJECTION_INVALID");
    return { publicPayload, dashboardPayload: null };
  }
  const projection = parseDashboardSnapshot(dashboard);
  if (projection.blockNumber !== snapshot.blockNumber || lower(projection.blockHash) !== lower(snapshot.blockHash)
    || projection.verifiedAt !== snapshot.generatedAt || projection.blockTimestamp !== snapshot.blockTimestamp
    || !same(projection.deployments, snapshot.deployments) || !same(projection.metrics, snapshot.business)) throw new Error("VERIFIED_SNAPSHOT_PROJECTION_INVALID");
  return { publicPayload, dashboardPayload: projection };
}
// Publications this process already checked in full (see readVerifiedPublicSnapshot). Every check but the age depends only on
// the payload and this process's configuration, so a repeated parse checks the age alone.
const verifiedPublications = new WeakMap<object, PublicOnchainSnapshot>();
const PUBLIC_SNAPSHOT_MAX_AGE_MS = 15 * 60_000;
function isFresh(generatedAt: string, now: number): boolean {
  const verifiedAt = Date.parse(generatedAt);
  return verifiedAt <= now && now - verifiedAt <= PUBLIC_SNAPSHOT_MAX_AGE_MS;
}
export function parseVerifiedSnapshot(value: unknown, now = Date.now()): PublicOnchainSnapshot {
  const verified = typeof value === "object" && value !== null ? verifiedPublications.get(value) : undefined;
  if (verified) {
    if (!isFresh(verified.generatedAt, now)) throw new Error("VERIFIED_SNAPSHOT_INVALID");
    return verified;
  }
  return finishOnchainWork(parseVerifiedSnapshotSteps(value, now));
}
export function validatePublication(source: PublicOnchainSnapshot, dashboard: unknown): Publication {
  return finishOnchainWork(validatePublicationSteps(source, dashboard));
}
export function validatePublicationAsync(source: PublicOnchainSnapshot, dashboard: unknown, signal?: AbortSignal): Promise<Publication> {
  return runOnchainWork(validatePublicationSteps(source, dashboard), signal);
}

function database() {
  const env = loadServerEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
// The ledger arrays are stored in chunks named by the sha256 of their content (20270120316000). The ledger grows at its end,
// so a refresh of an unchanged ledger finds every action and transaction chunk stored, and a new action changes only the
// last chunk of each. The verifier seals every fact to the block of its run, so the facts change every run: they are kept
// in their own chunks (fact chunk n holds the facts of action chunk n, null for an action without facts).
export const ACTIONS_PER_CHUNK = 1000;
export const TRANSACTIONS_PER_CHUNK = 5000;
type LedgerKind = "actions" | "facts" | "transactions";
export type LedgerChunk = { digest: string; kind: LedgerKind; items: unknown[] };
const ledgerChunk = (kind: LedgerKind, items: unknown[]): LedgerChunk =>
  ({ digest: createHash("sha256").update(kind).update(JSON.stringify(items)).digest("hex"), kind, items });
function* ledgerChunkSteps(snapshot: PublicOnchainSnapshot): Generator<void, LedgerChunk[]> {
  const chunks: LedgerChunk[] = [];
  for (let start = 0; start < snapshot.actions.length; start += ACTIONS_PER_CHUNK) {
    yield;
    const part = snapshot.actions.slice(start, start + ACTIONS_PER_CHUNK);
    chunks.push(ledgerChunk("actions", part.map(({ facts: _facts, ...action }) => action)));
    yield;
    chunks.push(ledgerChunk("facts", part.map(action => action.facts ?? null)));
  }
  for (let start = 0; start < snapshot.transactions.length; start += TRANSACTIONS_PER_CHUNK) {
    yield;
    chunks.push(ledgerChunk("transactions", snapshot.transactions.slice(start, start + TRANSACTIONS_PER_CHUNK)));
  }
  return chunks;
}
export function ledgerChunks(snapshot: PublicOnchainSnapshot): LedgerChunk[] {
  return finishOnchainWork(ledgerChunkSteps(snapshot));
}
// A publication of the chunked writer keeps empty ledger arrays in public_payload: put its chunks back in their order.
// Without chunk digests the row comes from the previous writer and public_payload holds the whole ledger.
// Chunk digests travel in the request URL: 40 of them stay near 2.7 KB, below common 8 KB URL limits at the 50,000-action cap.
const CHUNKS_PER_READ = 40;
async function readChunks(db: ReturnType<typeof database>, digests: string[], columns: "digest" | "digest,items", signal: AbortSignal, code: string) {
  const unique = [...new Set(digests)];
  const rows: { digest: string; items?: unknown }[] = [];
  for (let start = 0; start < unique.length; start += CHUNKS_PER_READ) {
    const { data, error } = await db.from("onchain_verified_snapshot_chunk").select(columns).in("digest", unique.slice(start, start + CHUNKS_PER_READ)).abortSignal(signal);
    if (error || !data) throw new Error(code);
    rows.push(...(data as unknown as { digest: string; items?: unknown }[]));
  }
  return rows;
}
type StoredChunks = { action_chunks?: string[] | null; fact_chunks?: string[] | null; transaction_chunks?: string[] | null };
async function joinLedgerChunks(payload: unknown, row: StoredChunks, signal: AbortSignal, withTransactions: boolean): Promise<unknown> {
  const envelope = payload as { snapshot?: Record<string, unknown> } | null;
  const { action_chunks: actionChunks, fact_chunks: factChunks, transaction_chunks: transactionChunks } = row;
  if (!actionChunks || !factChunks || !transactionChunks || !envelope?.snapshot) return payload;
  const wanted = [...actionChunks, ...factChunks, ...(withTransactions ? transactionChunks : [])];
  const stored = new Map<string, unknown>();
  for (const row of await readChunks(database(), wanted, "digest,items", signal, "VERIFIED_SNAPSHOT_READ_UNAVAILABLE")) stored.set(row.digest, row.items);
  const join = (digests: string[]) => digests.flatMap(digest => {
    const items = stored.get(digest);
    if (!Array.isArray(items)) throw new Error("VERIFIED_SNAPSHOT_READ_UNAVAILABLE");
    return items as unknown[];
  });
  const actions = join(actionChunks), facts = join(factChunks);
  if (facts.length !== actions.length) throw new Error("VERIFIED_SNAPSHOT_READ_UNAVAILABLE");
  return { ...envelope, snapshot: { ...envelope.snapshot,
    actions: actions.map((action, index) => facts[index] === null ? action : { ...(action as object), facts: facts[index] }),
    transactions: withTransactions ? join(transactionChunks) : [] } };
}
function assertStoredMetadata(row: Record<string, unknown>, blockNumber: string, blockHash: string, verifiedAt: string) {
  const meta = z.object({ block_number: z.union([integer, count]), block_hash: hash, verified_at: timestamp }).parse(row);
  if (String(meta.block_number) !== blockNumber || lower(meta.block_hash) !== lower(blockHash)
    || Date.parse(meta.verified_at) !== Date.parse(verifiedAt)) throw new Error("VERIFIED_SNAPSHOT_STORED_METADATA_INVALID");
}
// The public page and API read the header row on every request (about 1.4 KB and the chunk digests) and the ledger chunks
// (about 39 MB in December 2026) only when the header names a publication this process has not read yet: once per refresh.
// While that read runs, or after it failed, the previous publication is served until 15 minutes after it was verified.
// Past that age a request waits for the read (up to its 4 seconds). If the read does not finish, the old publication is
// returned for its time only: getPublicOnchainResult rejects it and reports lastVerifiedAt. Concurrent requests share one read.
const PUBLIC_HEADER_COLUMNS = "public_payload,action_chunks,fact_chunks,transaction_chunks,block_number,block_hash,verified_at";
export const PUBLIC_LEDGER_LOAD_TIMEOUT_MS = 20_000;
type PublicRow = StoredChunks & { public_payload: unknown; block_number: unknown; block_hash: unknown; verified_at: string };
type VerifiedPublication = { configFingerprint: string; snapshot: PublicOnchainSnapshot };
let servedPublication: { key: string; payload: VerifiedPublication } | undefined;
let loadingPublication: { key: string; promise: Promise<VerifiedPublication> } | undefined;
function publicationKey(row: PublicRow): string {
  return createHash("sha256").update(JSON.stringify([row.public_payload, row.action_chunks, row.fact_chunks, row.transaction_chunks,
    row.block_number, row.block_hash, row.verified_at])).digest("hex");
}
async function loadPublication(row: PublicRow): Promise<VerifiedPublication> {
  const started = Date.now();
  const signal = AbortSignal.timeout(PUBLIC_LEDGER_LOAD_TIMEOUT_MS);
  const payload = await joinLedgerChunks(row.public_payload, row, signal, true);
  const snapshot = await runOnchainWork(parseVerifiedSnapshotSteps(payload, Date.parse(row.verified_at)), signal);
  assertStoredMetadata(row, snapshot.blockNumber, snapshot.blockHash, snapshot.generatedAt);
  // Keep the checked copy only: the joined rows are released.
  const publication = { configFingerprint: (payload as VerifiedPublication).configFingerprint, snapshot };
  verifiedPublications.set(publication, snapshot);
  console.info("onchain_public_ledger_load", { elapsedMs: Date.now() - started, chunks: (row.action_chunks?.length ?? 0) + (row.fact_chunks?.length ?? 0)
    + (row.transaction_chunks?.length ?? 0), actions: snapshot.actions.length, transactions: snapshot.transactions.length });
  return publication;
}
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error("VERIFIED_SNAPSHOT_READ_UNAVAILABLE"));
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
export async function readVerifiedPublicSnapshot(): Promise<unknown> {
  const signal = AbortSignal.timeout(4000);
  const { data, error } = await database().from("onchain_verified_snapshot").select(PUBLIC_HEADER_COLUMNS).eq("id", true).abortSignal(signal).maybeSingle();
  if (error) throw new Error("VERIFIED_SNAPSHOT_READ_UNAVAILABLE");
  if (!data) return undefined;
  const row = data as PublicRow;
  // A row of the previous writer holds the whole ledger in public_payload: it is checked as it is, per request.
  if (!row.action_chunks || !row.fact_chunks || !row.transaction_chunks) {
    const snapshot = parseVerifiedSnapshot(row.public_payload, Date.parse(row.verified_at));
    assertStoredMetadata(row, snapshot.blockNumber, snapshot.blockHash, snapshot.generatedAt);
    return row.public_payload;
  }
  const key = publicationKey(row);
  if (servedPublication?.key === key) return servedPublication.payload;
  if (loadingPublication?.key !== key) {
    const promise: Promise<VerifiedPublication> = loadPublication(row).then(payload => {
      servedPublication = { key, payload };
      return payload;
    }).finally(() => { if (loadingPublication?.promise === promise) loadingPublication = undefined; });
    promise.catch((error: unknown) => console.warn("onchain_public_ledger_load", { state: "failed", code: publishFailureCode(error) }));
    loadingPublication = { key, promise };
  }
  const previous = servedPublication?.payload;
  if (previous && isFresh(previous.snapshot.generatedAt, Date.now())) return previous;
  const next = untilAborted(loadingPublication!.promise, signal);
  return previous ? next.catch(() => previous) : next;
}
export async function readVerifiedDashboardSnapshot(): Promise<unknown> {
  const { data, error } = await database().from("onchain_verified_snapshot").select("dashboard_payload,block_number,block_hash,verified_at").eq("id", true).abortSignal(AbortSignal.timeout(4000)).maybeSingle();
  if (error) throw new Error("DASHBOARD_READ_UNAVAILABLE");
  if (!data?.dashboard_payload) return undefined;
  const snapshot = parseDashboardSnapshot(data.dashboard_payload);
  assertStoredMetadata(data, snapshot.blockNumber, snapshot.blockHash, snapshot.verifiedAt);
  return data.dashboard_payload;
}
const storedFactsSchema = z.object({ snapshot: z.object({ blockNumber: integer, blockHash: hash, actions: z.array(z.unknown()).max(MAX_PUBLIC_ACTIONS) }) });
// A request carries its binding version as uint32; any other stored value is not a fact the verifier sealed.
const storedFactSchema = z.object({ hubAddress: address, actionId: hash, sourceOccurrence: hash, facts: z.object({ digest: hash, bindingVersion: count.max(0xffff_ffff) }).strict() });
function* storedActionFactSteps(payload: unknown): Generator<void, VerifiedActionFacts> {
  const facts: VerifiedActionFacts = new Map();
  const stored = storedFactsSchema.safeParse(payload);
  // No publication yet, or one from before facts were published: every action is verified in full.
  if (!stored.success) return facts;
  const anchorBlockNumber = BigInt(stored.data.snapshot.blockNumber), anchorBlockHash = stored.data.snapshot.blockHash as `0x${string}`;
  for (const candidate of stored.data.snapshot.actions) {
    yield;
    const action = storedFactSchema.safeParse(candidate);
    if (action.success) facts.set(verifiedActionFactKey(action.data.hubAddress, action.data.actionId), {
      digest: action.data.facts.digest as `0x${string}`, bindingVersion: action.data.facts.bindingVersion,
      sourceOccurrence: action.data.sourceOccurrence as `0x${string}`, anchorBlockNumber, anchorBlockHash });
  }
  return facts;
}
/** Facts of the last publication, anchored to its finalized block. The verifier checks each one before reuse. */
export function storedActionFacts(payload: unknown, signal?: AbortSignal): Promise<VerifiedActionFacts> {
  return runOnchainWork(storedActionFactSteps(payload), signal);
}
export async function readStoredActionFacts(signal?: AbortSignal): Promise<VerifiedActionFacts> {
  const readSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000);
  const { data, error } = await database().from("onchain_verified_snapshot").select("public_payload,action_chunks,fact_chunks,transaction_chunks,block_number,block_hash,verified_at").eq("id", true)
    .abortSignal(readSignal).maybeSingle();
  if (error) throw new Error("VERIFIED_SNAPSHOT_READ_UNAVAILABLE");
  if (!data) return new Map();
  const snapshot = (data.public_payload as { snapshot?: { blockNumber?: unknown; blockHash?: unknown; generatedAt?: unknown } } | null)?.snapshot;
  // A row whose columns disagree with its payload is not a publication this code wrote: verify in full.
  try { assertStoredMetadata(data, String(snapshot?.blockNumber), String(snapshot?.blockHash), String(snapshot?.generatedAt)); } catch { return new Map(); }
  // Facts live in the actions only; the transaction chunks are not read.
  return storedActionFacts(await joinLedgerChunks(data.public_payload, data, readSignal, false), signal);
}
// Same value as the statement_timeout of publish_onchain_verified_snapshot (20270120316000): the database ends the call at 30 s.
export const SNAPSHOT_SAVE_TIMEOUT_MS = 30_000;
// Only fixed codes reach the log: no payload, row content or database message.
function publishFailureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /^VERIFIED_SNAPSHOT_[A-Z_]+$/.test(message) ? message : "PUBLISH_FAILED";
}
export async function publishVerifiedSnapshot(source: PublicOnchainSnapshot, dashboard: DashboardSnapshot | null, signal?: AbortSignal): Promise<boolean> {
  const started = Date.now();
  try {
    const { publicPayload, dashboardPayload } = await validatePublicationAsync(source, dashboard, signal);
    const chunks = await runOnchainWork(ledgerChunkSteps(publicPayload.snapshot), signal);
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(SNAPSHOT_SAVE_TIMEOUT_MS);
    const callSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const db = database();
    const header = { ...publicPayload, snapshot: { ...publicPayload.snapshot, actions: [], transactions: [] } };
    const digests = (kind: LedgerKind) => chunks.filter(chunk => chunk.kind === kind).map(chunk => chunk.digest);
    let state: unknown;
    let sentChunks = 0, requestBytes = 0;
    // A chunk found stored can be removed before the call (unused for an hour); the second attempt sends it.
    for (let attempt = 0; attempt < 2 && state !== "updated" && state !== "stale"; attempt++) {
      const stored = new Set((await readChunks(db, chunks.map(chunk => chunk.digest), "digest", callSignal, "VERIFIED_SNAPSHOT_WRITE_UNAVAILABLE")).map(row => row.digest));
      const args = { p_public_payload: header, p_action_chunks: digests("actions"), p_fact_chunks: digests("facts"), p_transaction_chunks: digests("transactions"),
        p_new_chunks: chunks.filter(chunk => !stored.has(chunk.digest)), p_dashboard_payload: dashboardPayload };
      sentChunks += args.p_new_chunks.length;
      requestBytes += Buffer.byteLength(JSON.stringify(args));
      const { data, error } = await db.rpc("publish_onchain_verified_snapshot", args).abortSignal(callSignal);
      // 57014 is PostgreSQL's query_canceled: the statement_timeout of the function was reached.
      if (error) throw new Error(error.code === "57014" ? "VERIFIED_SNAPSHOT_WRITE_TIMEOUT" : "VERIFIED_SNAPSHOT_WRITE_UNAVAILABLE");
      state = data;
    }
    if (state !== "updated" && state !== "stale") throw new Error("VERIFIED_SNAPSHOT_WRITE_UNAVAILABLE");
    console.info("onchain_dashboard_publish", { state, elapsedMs: Date.now() - started, chunks: chunks.length, sentChunks, requestBytes });
    return state === "updated";
  } catch (error) {
    console.warn("onchain_dashboard_verification", { state: "failed", phase: "publish", elapsedMs: Date.now() - started,
      code: signal?.aborted ? "CANCELLED_OR_TIMEOUT" : publishFailureCode(error) });
    throw error;
  }
}
