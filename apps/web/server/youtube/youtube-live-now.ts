import "server-only";
import { parseYouTubeChannelUrl } from "@/features/live/domain/youtube-channel";
import { getCachedYouTubeLiveObservation } from "./cached-youtube-live-source";
import type { YouTubeLiveObserver } from "./youtube-live-source";
import { readUploadsLiveNow, type YouTubeLiveNow } from "./youtube-uploads";

/** How long one answer serves every viewer of the page. Three units a look is at most 1,440 a day for a channel. */
export const LIVE_NOW_FRESH_MS = 3 * 60_000;
type Deps = { readUploads?: typeof readUploadsLiveNow; observe?: YouTubeLiveObserver; now?: () => number };

/**
 * What a channel is airing now, latest start first. The uploads list answers first. When it shows nothing, the shared live observer the home
 * strip already pays for (search, kept an hour) is asked too, for a broadcast the uploads list does not show yet.
 */
export function createYouTubeLiveNowReader(deps: Deps = {}) {
  const readUploads = deps.readUploads ?? readUploadsLiveNow, observe = deps.observe ?? getCachedYouTubeLiveObservation, now = deps.now ?? Date.now;
  const known = new Map<string, { at: number; lives: Promise<YouTubeLiveNow[]> }>();
  async function look(channelUrl: string): Promise<YouTubeLiveNow[]> {
    const uploads = await readUploads(channelUrl).catch(() => null);
    if (uploads?.lives.length) return uploads.lives;
    const target = parseYouTubeChannelUrl(channelUrl);
    if (!target) return [];
    const seen = await observe(target).catch(() => null);
    return seen?.state === "live" && seen.videoId && seen.actualStartTime
      ? [{ videoId: seen.videoId, title: seen.title ?? "", startedAt: seen.actualStartTime }] : [];
  }
  return (channelUrl: string): Promise<YouTubeLiveNow[]> => {
    const held = known.get(channelUrl);
    if (held && now() - held.at < LIVE_NOW_FRESH_MS) return held.lives;
    const lives = look(channelUrl);
    known.set(channelUrl, { at: now(), lives });
    return lives;
  };
}

export const readYouTubeLiveNow = createYouTubeLiveNowReader();
