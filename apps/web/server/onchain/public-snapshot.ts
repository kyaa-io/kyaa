import "server-only";
import { parseVerifiedSnapshot, readVerifiedPublicSnapshot } from "./verified-snapshot";
import type { PublicOnchainResult } from "./public-types";

// Only fixed codes reach the log: no payload, row content or database message.
const readFailureCode = (error: unknown) => error instanceof Error && /^VERIFIED_SNAPSHOT_[A-Z_]+$/.test(error.message) ? error.message : "READ_FAILED";

export async function getPublicOnchainResult(read = readVerifiedPublicSnapshot): Promise<PublicOnchainResult> {
  const started = Date.now();
  let stored: unknown;
  try {
    stored = await read();
    return { state: "available", snapshot: parseVerifiedSnapshot(stored) };
  } catch (error) {
    console.warn("onchain_public_read", { state: "unavailable", elapsedMs: Date.now() - started, code: readFailureCode(error) });
    // A stale, fully verified payload can supply its timestamp, never current metrics.
    const generatedAt = (stored as { snapshot?: { generatedAt?: string } } | undefined)?.snapshot?.generatedAt;
    if (generatedAt && Date.parse(generatedAt) <= Date.now()) {
      try {
        parseVerifiedSnapshot(stored, Date.parse(generatedAt));
        return { state: "unavailable", lastVerifiedAt: generatedAt };
      } catch { /* Invalid payloads cannot supply a verified timestamp. */ }
    }
    return { state: "unavailable" };
  }
}
