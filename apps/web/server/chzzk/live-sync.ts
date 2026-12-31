import "server-only";

import type { PublishedCelebrity } from "../content/content-domain";
import { parseCanonicalChzzkChannelUrl } from "@/features/live/domain/chzzk-live";
import { fetchChzzkLiveObservations, type ChzzkLiveScan } from "./live-source";
import type { ChzzkLiveRepository } from "./live-repository";

export type ChzzkLiveSyncResult = Readonly<{ complete: boolean; live: number; offline: number; pages: number; durationMs: number }>;

export async function syncChzzkLive(input: {
  celebrities: readonly PublishedCelebrity[];
  repository: ChzzkLiveRepository;
  clientId: string;
  clientSecret: string;
  observe?: typeof fetchChzzkLiveObservations;
  now?: () => Date;
  /** Runs after the write, also when the write fails: a slow scan must be reported either way. Must not throw. */
  onScan?: (result: ChzzkLiveSyncResult, stored: boolean) => Promise<void>;
}): Promise<ChzzkLiveSyncResult> {
  const ids = [...new Set(input.celebrities.flatMap((celebrity) => celebrity.socialLinks
    .filter((link) => link.platform === "chzzk")
    .map((link) => parseCanonicalChzzkChannelUrl(link.url))
    .filter((value): value is string => value !== null)))];
  const started = Date.now();
  const scan: ChzzkLiveScan = await (input.observe ?? fetchChzzkLiveObservations)(ids, {
    clientId: input.clientId, clientSecret: input.clientSecret, now: input.now,
  });
  const durationMs = Date.now() - started;
  const result = { pages: scan.pages, durationMs, complete: scan.complete, live: scan.observations.filter((value) => value.state === "live").length,
    offline: scan.complete ? scan.observations.filter((value) => value.state === "offline").length : 0 };
  let stored = false;
  try {
    await input.repository.write(scan.complete ? scan.observations : scan.observations.filter((value) => value.state === "live"));
    stored = true;
  } finally {
    await input.onScan?.(result, stored);
  }
  return result;
}
