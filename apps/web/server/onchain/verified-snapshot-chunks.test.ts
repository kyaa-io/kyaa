import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "http://localhost", SUPABASE_SERVICE_ROLE_KEY: "test-key" }) }));

// An in-memory stand-in for onchain_verified_snapshot, its chunk table and publish_onchain_verified_snapshot (20270120316000).
type Chunk = { digest: string; kind: string; items: unknown[] };
const db = vi.hoisted(() => ({
  chunks: new Map<string, { kind: string; items: unknown[] }>(),
  row: null as null | { public_payload: unknown; action_chunks: string[]; fact_chunks: string[]; transaction_chunks: string[]; block_number: string; block_hash: string; verified_at: string },
  inserted: [] as string[][],
  lookups: [] as number[],
  beforePublish: undefined as undefined | (() => void),
  // Set by a test to hold every chunk read until it resolves.
  chunkReadGate: undefined as undefined | Promise<void>,
  // JSON bytes of what the readers received from the row and the chunk table.
  readBytes: 0,
}));
vi.mock("@/server/data/client", () => ({ createClient: () => ({
  from: (table: string) => ({ select: () => ({
    in: (_column: string, digests: string[]) => { db.lookups.push(digests.length); return { abortSignal: async () => {
      await db.chunkReadGate;
      const data = digests.filter(digest => db.chunks.has(digest)).map(digest => ({ digest, items: db.chunks.get(digest)!.items }));
      db.readBytes += Buffer.byteLength(JSON.stringify(data));
      return { error: null, data };
    } }; },
    eq: () => ({ abortSignal: () => ({ maybeSingle: async () => {
      if (table !== "onchain_verified_snapshot") throw new Error("unexpected table");
      db.readBytes += Buffer.byteLength(JSON.stringify(db.row));
      return { data: db.row, error: null };
    } }) }),
  }) }),
  rpc: (name: string, args: { p_public_payload: { snapshot: { blockNumber: string; blockHash: string; generatedAt: string } };
    p_action_chunks: string[]; p_fact_chunks: string[]; p_transaction_chunks: string[]; p_new_chunks: Chunk[] }) => ({ abortSignal: async () => {
    if (name !== "publish_onchain_verified_snapshot") throw new Error("unexpected rpc");
    db.beforePublish?.(); db.beforePublish = undefined;
    db.inserted.push(args.p_new_chunks.map(chunk => chunk.digest));
    for (const chunk of args.p_new_chunks) if (!db.chunks.has(chunk.digest)) db.chunks.set(chunk.digest, { kind: chunk.kind, items: chunk.items });
    const missing = [...args.p_action_chunks.map(digest => [digest, "actions"]), ...args.p_fact_chunks.map(digest => [digest, "facts"]),
      ...args.p_transaction_chunks.map(digest => [digest, "transactions"])]
      .some(([digest, kind]) => db.chunks.get(digest)?.kind !== kind);
    if (missing) return { data: "missing_chunks", error: null };
    const s = args.p_public_payload.snapshot;
    db.row = { public_payload: args.p_public_payload, action_chunks: args.p_action_chunks, fact_chunks: args.p_fact_chunks, transaction_chunks: args.p_transaction_chunks,
      block_number: s.blockNumber, block_hash: s.blockHash.toLowerCase(), verified_at: s.generatedAt };
    return { data: "updated", error: null };
  } }),
}) }));

import { ACTIONS_PER_CHUNK, TRANSACTIONS_PER_CHUNK, ledgerChunks, publishVerifiedSnapshot, readStoredActionFacts, readVerifiedPublicSnapshot } from "./verified-snapshot";
import { getPublicOnchainResult } from "./public-snapshot";
import { dashboardConfigFingerprint } from "./verified-snapshot";
import { onchainConfig } from "./public-config";
import type { PublicOnchainAction, PublicOnchainSnapshot } from "./public-types";

// The production ledger on 2026-12-20: 27,291 actions and 27,292 lifecycle transactions.
const ACTIONS = 27_291;
const hex = (seed: number, length: number) => `0x${seed.toString(16).padStart(length, "0").slice(-length)}`;
const deployment = onchainConfig.deployments.find(entry => entry.writeStatus === "current") ?? onchainConfig.deployments.at(-1)!;
// The verifier seals every fact to the block of its run: `seal` stands for that block.
function action(index: number, seal: number): PublicOnchainAction {
  return { actionId: hex(index + 1, 64), occurrenceId: hex(index + 2, 64), sourceOccurrence: hex(index + 3, 64), revision: 1, actionCode: 10,
    wallet: hex(index + 7, 40), creatorId: hex(index + 4, 64), campaignId: hex(0, 64), occurredDay: 20807, easUid: hex(index + 5, 64),
    txHash: hex(index + 6, 64), blockNumber: String(BigInt(deployment.fromBlock) + BigInt(index)), hubAddress: deployment.hubAddress,
    environmentId: onchainConfig.environmentId, sourceDeployment: deployment.label, status: "ACTIVE", current: true, qa: false, origin: "NATIVE",
    credentials: [], facts: { digest: hex(index * 7919 + seal, 64), bindingVersion: 2 } };
}
function ledger(actions: number, seal = 0, now = Date.now()): PublicOnchainSnapshot {
  const metrics = { uniqueActiveWallets: 0, actionCounts: {}, passportCredentials: 0, mintedCredentials: 0, lifecycleTransactions: 0, currentActionTransactions: 0 };
  const rows = Array.from({ length: actions }, (_value, index) => action(index, seal));
  return { version: 2, network: onchainConfig.network, chainId: onchainConfig.chainId, hubAddress: onchainConfig.hubAddress,
    environmentId: onchainConfig.environmentId, schemaUid: onchainConfig.schemaUid, fromBlock: String(onchainConfig.fromBlock),
    blockNumber: String(BigInt(deployment.fromBlock) + BigInt(actions) + BigInt(Math.floor(now / 1000) % 1000)), blockHash: hex(now, 64),
    generatedAt: new Date(now).toISOString(), blockTimestamp: new Date(now - 1000).toISOString(),
    deployments: onchainConfig.deployments.map(entry => ({ ...entry, fromBlock: String(entry.fromBlock), actionCount: entry.hubAddress === deployment.hubAddress ? actions : 0 })),
    business: null, businessUnavailableReason: "cross_hub_source_collision", raw: metrics, excludedQaWallets: [...onchainConfig.qaWallets],
    excludedQaActions: 0, historicalActions: 0, actions: rows,
    transactions: rows.map(row => ({ txHash: row.txHash, blockNumber: row.blockNumber, hubAddress: row.hubAddress, kind: "record" as const, qa: false, origin: "NATIVE" as const })) };
}
// What the previous writer sent to replace_onchain_verified_snapshot: the whole publication.
const wholePublicationBytes = (snapshot: PublicOnchainSnapshot) =>
  Buffer.byteLength(JSON.stringify({ p_public_payload: { configFingerprint: dashboardConfigFingerprint(), snapshot }, p_dashboard_payload: null }));
let info: ReturnType<typeof vi.spyOn>;
const published = () => info.mock.calls.filter((call: unknown[]) => call[0] === "onchain_dashboard_publish").map((call: unknown[]) => call[1] as { state: string; chunks: number; sentChunks: number; requestBytes: number });
beforeEach(() => {
  db.chunks.clear(); db.row = null; db.inserted = []; db.lookups = []; db.beforePublish = undefined; db.chunkReadGate = undefined; db.readBytes = 0;
  info = vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

it("sends no action or transaction chunk when the ledger is unchanged, only the header and the resealed facts", async () => {
  const first = ledger(ACTIONS, 1);
  expect(await publishVerifiedSnapshot(first, null)).toBe(true);
  const second = ledger(ACTIONS, 2);
  second.blockNumber = String(BigInt(first.blockNumber) + 300n); second.blockHash = hex(42, 64);
  expect(await publishVerifiedSnapshot(second, null)).toBe(true);

  const [firstRun, secondRun] = published();
  const actionChunks = Math.ceil(ACTIONS / ACTIONS_PER_CHUNK);
  const expectedChunks = 2 * actionChunks + Math.ceil(ACTIONS / TRANSACTIONS_PER_CHUNK);
  expect(firstRun).toMatchObject({ state: "updated", chunks: expectedChunks, sentChunks: expectedChunks });
  expect(secondRun).toMatchObject({ state: "updated", chunks: expectedChunks, sentChunks: actionChunks });
  const kinds = new Map(ledgerChunks(second).map(chunk => [chunk.digest, chunk.kind]));
  expect(db.inserted[1].every(digest => kinds.get(digest) === "facts")).toBe(true);
  const before = wholePublicationBytes(second);
  console.log(`payload bytes: previous writer ${before}, first chunked run ${firstRun.requestBytes}, unchanged ledger ${secondRun.requestBytes}`);
  expect(before).toBeGreaterThan(20_000_000);
  expect(secondRun.requestBytes).toBeLessThan(before / 8);
}, 60_000);

it("sends only the last action and transaction chunk when one action is added", async () => {
  await publishVerifiedSnapshot(ledger(ACTIONS, 1), null);
  await publishVerifiedSnapshot(ledger(ACTIONS + 1, 2), null);
  const [, grown] = published();
  const last = ledgerChunks(ledger(ACTIONS + 1, 2));
  const sent = db.inserted[1].filter(digest => last.find(chunk => chunk.digest === digest)?.kind !== "facts");
  expect(sent).toEqual([last.filter(chunk => chunk.kind === "actions").at(-1)!.digest, last.at(-1)!.digest]);
  console.log(`payload bytes: one new action ${grown.requestBytes}`);
  expect(grown.requestBytes).toBeLessThan(4_000_000);
}, 60_000);

it("sends nothing but the header when the facts did not change either", async () => {
  await publishVerifiedSnapshot(ledger(ACTIONS, 1), null);
  await publishVerifiedSnapshot(ledger(ACTIONS, 1), null);
  const [, same] = published();
  expect(same.sentChunks).toBe(0);
  expect(db.inserted[1]).toEqual([]);
  expect(same.requestBytes).toBeLessThan(10_000);
  // 62 digests are asked in requests of at most 40, so the URL stays short at the 50,000-action cap.
  expect(Math.max(...db.lookups)).toBeLessThanOrEqual(40);
  expect(db.lookups.slice(0, 2)).toEqual([40, 22]);
}, 60_000);

it("serves readers the same publication as before: header, actions and transactions in their order", async () => {
  const source = ledger(2_500);
  await publishVerifiedSnapshot(source, null);
  expect(await readVerifiedPublicSnapshot()).toEqual({ configFingerprint: dashboardConfigFingerprint(), snapshot: source });
  expect(await getPublicOnchainResult()).toEqual({ state: "available", snapshot: source });
  const facts = await readStoredActionFacts();
  expect(facts.size).toBe(2_500);
  // The row holds only the header; the ledger is in the chunks.
  expect((db.row!.public_payload as { snapshot: PublicOnchainSnapshot }).snapshot.actions).toEqual([]);
  expect(db.row!.action_chunks).toHaveLength(3);
  expect(db.row!.fact_chunks).toHaveLength(3);
  expect(db.row!.transaction_chunks).toHaveLength(1);
  // The stored actions carry no facts; the facts come back from their own chunks.
  expect(db.chunks.get(db.row!.action_chunks[0])!.items[0]).not.toHaveProperty("facts");
});

it("reports the ledger unavailable when a chunk of the stored publication is gone and no earlier publication was read", async () => {
  await publishVerifiedSnapshot(ledger(2_500), null);
  db.chunks.delete(db.row!.action_chunks[1]);
  // A new process: nothing read yet.
  vi.resetModules();
  const fresh = await import("./verified-snapshot"), freshResult = await import("./public-snapshot");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await expect(fresh.readVerifiedPublicSnapshot()).rejects.toThrow("VERIFIED_SNAPSHOT_READ_UNAVAILABLE");
  expect(await freshResult.getPublicOnchainResult()).toEqual({ state: "unavailable" });
});

it("sends a chunk again when it was removed between the lookup and the call", async () => {
  await publishVerifiedSnapshot(ledger(2_500), null);
  const removed = db.row!.action_chunks[0];
  db.beforePublish = () => db.chunks.delete(removed);
  expect(await publishVerifiedSnapshot(ledger(2_500), null)).toBe(true);
  expect(db.inserted.slice(1)).toEqual([[], [removed]]);
  expect(await readVerifiedPublicSnapshot()).toMatchObject({ snapshot: { actions: expect.any(Array) } });
});

// Public reads (FIX-ONCHAIN-PUBLIC-READ-1221): the ledger chunks are read once per publication, not per request.
// Each test starts as a new process: no publication read yet.
async function freshReader() {
  vi.resetModules();
  return { publish: (await import("./verified-snapshot")).publishVerifiedSnapshot, read: (await import("./public-snapshot")).getPublicOnchainResult };
}
// Reads of one publication, told apart by its action count: an earlier test's background read can log during a later test.
const publicReads = (actions: number) => info.mock.calls.filter((call: unknown[]) => call[0] === "onchain_public_ledger_load"
  && (call[1] as { actions?: number }).actions === actions).length;
it("reads the ledger chunks once per publication; later requests read only the header row", async () => {
  const { publish, read } = await freshReader();
  const source = ledger(ACTIONS, 1);
  await publish(source, null);
  db.readBytes = 0;
  let started = performance.now();
  expect(await read()).toEqual({ state: "available", snapshot: source });
  const firstMs = performance.now() - started, firstBytes = db.readBytes;
  db.readBytes = 0;
  started = performance.now();
  const second = await read();
  const secondMs = performance.now() - started, secondBytes = db.readBytes;
  expect(second).toEqual({ state: "available", snapshot: source });
  console.log(`public read bytes: first request ${firstBytes} (${firstMs.toFixed(0)} ms), next request ${secondBytes} (${secondMs.toFixed(1)} ms)`);
  expect(firstBytes).toBeGreaterThan(20_000_000);
  expect(secondBytes).toBeLessThan(10_000);
  expect(secondMs).toBeLessThan(4000);
  expect(publicReads(ACTIONS)).toBe(1);
  // The same order and count the page and the download rely on.
  if (second.state !== "available") throw new Error("unavailable");
  expect(second.snapshot.actions).toHaveLength(ACTIONS);
  expect(second.snapshot.actions.map(entry => entry.actionId)).toEqual(source.actions.map(entry => entry.actionId));
  expect(second.snapshot.transactions).toHaveLength(ACTIONS);
}, 60_000);

it("shares one chunk read among concurrent requests", async () => {
  const { publish, read } = await freshReader();
  const source = ledger(2_500, 3);
  await publish(source, null);
  db.lookups = [];
  const results = await Promise.all(Array.from({ length: 5 }, () => read()));
  expect(results.every(result => result.state === "available" && result.snapshot.blockHash === source.blockHash)).toBe(true);
  // 7 chunks: one lookup of the chunk table for all five requests.
  expect(db.lookups).toEqual([7]);
});

it("serves the previous publication while the next one is read, and stops serving it 15 minutes after it was verified", async () => {
  const { publish, read } = await freshReader();
  const first = ledger(2_500, 4, Date.now() - 2000);
  await publish(first, null);
  expect(await read()).toMatchObject({ state: "available", snapshot: { blockHash: first.blockHash } });
  const next = ledger(2_501, 5, Date.now() - 1000);
  next.blockHash = hex(77, 64);
  await publish(next, null);
  // The first request after the refresh starts the read and gets the previous publication at once.
  expect(await read()).toMatchObject({ state: "available", snapshot: { blockHash: first.blockHash } });
  await vi.waitFor(() => expect(publicReads(2_501)).toBe(1));
  expect(await read()).toEqual({ state: "available", snapshot: next });

  // A later publication whose chunks cannot be read: the previous one stays only while it is younger than 15 minutes.
  const broken = ledger(2_502, 6);
  broken.blockHash = hex(78, 64);
  await publish(broken, null);
  db.chunks.delete(db.row!.action_chunks[0]);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  expect(await read()).toMatchObject({ state: "available", snapshot: { blockHash: next.blockHash } });
  await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("onchain_public_ledger_load", { state: "failed", code: "VERIFIED_SNAPSHOT_READ_UNAVAILABLE" }));
  vi.spyOn(Date, "now").mockReturnValue(Date.parse(next.generatedAt) + 15 * 60_000 + 1);
  expect(await read()).toEqual({ state: "unavailable", lastVerifiedAt: next.generatedAt });
  expect(warn).toHaveBeenCalledWith("onchain_public_read", expect.objectContaining({ state: "unavailable", code: "VERIFIED_SNAPSHOT_INVALID" }));
});

// STALE-CACHE-IDLE-503: a process without requests for over 15 minutes holds an expired copy while the database has a fresh one.
async function idleReader() {
  const reader = await freshReader();
  const start = Date.now(), later = start + 40 * 60_000;
  const old = ledger(2_500, 7, start - 1000);
  await reader.publish(old, null);
  expect(await reader.read()).toEqual({ state: "available", snapshot: old });
  // 40 minutes without a request; the refresh kept running and verified the next publication a minute ago.
  vi.spyOn(Date, "now").mockReturnValue(later);
  const next = ledger(2_503, 8, later - 60_000);
  await reader.publish(next, null);
  db.lookups = [];
  return { ...reader, old, next };
}
it("answers the first request after an idle period with the new publication, not with the expired copy", async () => {
  const { read, next } = await idleReader();
  const results = await Promise.all([read(), read(), read()]);
  expect(results).toEqual(Array.from({ length: 3 }, () => ({ state: "available", snapshot: next })));
  expect(await read()).toEqual({ state: "available", snapshot: next });
  // All four requests used one read of the new publication's 7 chunks.
  expect(db.lookups).toEqual([7]);
});

it("reports the last verified time after an idle period when the new publication cannot be read", async () => {
  const { read, old } = await idleReader();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  db.chunks.delete(db.row!.action_chunks[0]);
  expect(await read()).toEqual({ state: "unavailable", lastVerifiedAt: old.generatedAt });
});

it("stops waiting after 4 seconds when the new publication is still being read, and serves it once the read ends", async () => {
  const { read, old, next } = await idleReader();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  let release!: () => void;
  db.chunkReadGate = new Promise(resolve => { release = resolve; });
  const started = performance.now();
  expect(await read()).toEqual({ state: "unavailable", lastVerifiedAt: old.generatedAt });
  expect(performance.now() - started).toBeGreaterThan(3_900);
  expect(performance.now() - started).toBeLessThan(5_000);
  release();
  await vi.waitFor(() => expect(publicReads(next.actions.length)).toBe(1));
  expect(await read()).toEqual({ state: "available", snapshot: next });
  expect(db.lookups).toEqual([7]);
}, 15_000);
