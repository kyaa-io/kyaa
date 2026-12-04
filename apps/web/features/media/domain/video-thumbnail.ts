import { isRecordedReplayUrl } from "@/features/live/domain/live-watch-link";
import instagramCovers from "./instagram-covers.json";

// Verified public covers remain available when TikTok blocks its oEmbed endpoint.
const curatedCovers: Record<string, string> = {
  // Instagram offers no public cover address; these are the covers of the videos mirrored with a fan page's seed.
  ...instagramCovers,
  "https://www.tiktok.com/@ifewknow/video/7690854938997558549": "/images/media/tiktok/7690854938997558549.jpg",
  "https://www.tiktok.com/@ifewknow/video/7689367463607192852": "/images/media/tiktok/7689367463607192852.jpg",
};

export function videoThumbnailUrl(href: string): string | null {
  const id = youtubeVideoId(href);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : curatedCovers[href] ?? null;
}

export function youtubeVideoId(href: string): string | null {
  if (!isRecordedReplayUrl("youtube", href)) return null;
  const url = new URL(href);
  return url.hostname === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") ?? url.pathname.split("/").at(-1)!;
}

/** Short-form by platform, for a cover whose own size is unknown: YouTube Shorts, TikTok, and Instagram videos (reels). */
export function isShortformVideoUrl(href: string): boolean {
  if (isRecordedReplayUrl("youtube", href)) return new URL(href).pathname.startsWith("/shorts/");
  return isRecordedReplayUrl("tiktok", href) || isRecordedReplayUrl("instagram", href);
}
