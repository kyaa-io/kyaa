import "server-only";
import { parseYouTubeChannelUrl } from "@/features/live/domain/youtube-channel";
import { getCachedYouTubeLiveObservation } from "./cached-youtube-live-source";
import type { YouTubeLiveObserver } from "./youtube-live-source";
import { readUploadsLiveNow, type YouTubeLiveNow } from "./youtube-uploads";

/** How long one answer serves every viewer of the page. Three units a look is at most 1,440 a day for a channel. */
export const LIVE_NOW_FRESH_MS = 3 * 60_000;
type Deps = { readUploads?: typeof readUploadsLiveNow; observe?: YouTubeLiveObserver; now?: () => number };

/**
 * Whether a channel is live now. The uploads list answers first. When it shows nothing, the shared live observer the home
 * strip already pays for (search, kept an hour) is asked too, for a broadcast the uploads list does not show yet.
 */
export function createYouTubeLiveNowReader(deps: Deps = {}) {
  const readUploads = deps.readUploads ?? readUploadsLiveNow, observe = deps.observe ?? getCachedYouTubeLiveObservation, now = deps.now ?? Date.now;
  const known = new Map<string, { at: number; live: Promise<YouTubeLiveNow | null> }>();
  async function look(channelUrl: string): Promise<YouTubeLiveNow | null> {
    const uploads = await readUploads(channelUrl).catch(() => null);
    if (uploads?.live) return uploads.live;
    const target = parseYouTubeChannelUrl(channelUrl);
    if (!target) return null;
    const seen = await observe(target).catch(() => null);
    return seen?.state === "live" && seen.videoId && seen.actualStartTime
      ? { videoId: seen.videoId, title: seen.title ?? "", startedAt: seen.actualStartTime } : null;
  }
  return (channelUrl: string): Promise<YouTubeLiveNow | null> => {
    const held = known.get(channelUrl);
    if (held && now() - held.at < LIVE_NOW_FRESH_MS) return held.live;
    const live = look(channelUrl);
    known.set(channelUrl, { at: now(), live });
    return live;
  };
}

export const readYouTubeLiveNow = createYouTubeLiveNowReader();
