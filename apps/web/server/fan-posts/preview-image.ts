import "server-only";
import { createContentPreview } from "../media/public-image-processing";

/** Preview copies of content assets, kept in this server's memory only: nothing new is stored, so deleting an asset needs no new step.
 * The route checks who may see the asset on every request before it reads here; an asset's bytes never change under its path. */
export const PREVIEW_CACHE_MAX_BYTES = 12 * 1024 * 1024;
export const PREVIEW_CACHE_TTL_MS = 10 * 60 * 1000;
/** Conversions that run at once: a home page asks for several originals together, and each decode takes memory and a processor. */
const CONVERSIONS_AT_ONCE = 2;

const cache = new Map<string, { bytes: Uint8Array<ArrayBuffer>; expiresAt: number }>();
let cachedBytes = 0;
const pending = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
let running = 0;
const waiting: Array<() => void> = [];

function drop(path: string) {
  const entry = cache.get(path);
  if (!entry) return;
  cachedBytes -= entry.bytes.byteLength;
  cache.delete(path);
}

function keep(path: string, bytes: Uint8Array<ArrayBuffer>) {
  drop(path);
  if (bytes.byteLength > PREVIEW_CACHE_MAX_BYTES) return;
  cache.set(path, { bytes, expiresAt: Date.now() + PREVIEW_CACHE_TTL_MS });
  cachedBytes += bytes.byteLength;
  for (const oldest of cache.keys()) {
    if (cachedBytes <= PREVIEW_CACHE_MAX_BYTES) break;
    drop(oldest);
  }
}

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= CONVERSIONS_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;
  try { return await work(); }
  finally {
    // The place passes straight to the next waiter.
    const next = waiting.shift();
    if (next) next(); else running -= 1;
  }
}

export async function readContentPreview(path: string, original: () => Promise<Blob>): Promise<Blob> {
  const entry = cache.get(path);
  if (entry && entry.expiresAt > Date.now()) {
    cache.delete(path);
    cache.set(path, entry);
    return new Blob([entry.bytes], { type: "image/webp" });
  }
  drop(path);
  let conversion = pending.get(path);
  if (!conversion) {
    conversion = inTurn(async () => createContentPreview(new Uint8Array(await (await original()).arrayBuffer())))
      .then((bytes) => { keep(path, bytes); return bytes; })
      .finally(() => { pending.delete(path); });
    pending.set(path, conversion);
  }
  return new Blob([await conversion], { type: "image/webp" });
}

export function resetContentPreviewCacheForTest() {
  cache.clear();
  cachedBytes = 0;
  pending.clear();
}
