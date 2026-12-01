import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createYouTubeLiveNowReader, LIVE_NOW_FRESH_MS } from "./youtube-live-now";
import { readUploadsLiveNow, readYouTubeUploads } from "./youtube-uploads";

const channel = "UCjEgs9WL31XJwKuhp8h-agA", url = "https://www.youtube.com/@tv-jg9bb";
const answer = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
function api(videos: object[]) {
  const asked: URL[] = [];
  const fetcher = (async (input: URL | string) => {
    const target = new URL(String(input)); asked.push(target);
    if (target.pathname.endsWith("/channels")) return answer({ items: [{ id: channel, contentDetails: { relatedPlaylists: { uploads: "UUjEgs9WL31XJwKuhp8h-agA" } } }] });
    if (target.pathname.endsWith("/playlistItems")) return answer({ items: videos.map(video => ({ contentDetails: { videoId: (video as { id: string }).id } })) });
    return answer({ items: videos });
  }) as typeof fetch;
  return { fetcher, asked };
}
const video = (id: string, state: "live" | "none", details?: object, embeddable = true) => ({ id, snippet: { channelId: channel, title: id, publishedAt: "2026-12-01T10:00:00Z", liveBroadcastContent: state }, status: { privacyStatus: "public", embeddable }, ...(details ? { liveStreamingDetails: details } : {}) });

describe("YouTube live now", () => {
  it("lists the embeddable broadcasts on air from the newest uploads, latest start first", async () => {
    const run = api([video("aaaaaaaaaaa", "live", { actualStartTime: "2026-12-01T10:00:21Z" }), video("bbbbbbbbbbb", "live", { actualStartTime: "2026-12-01T10:01:28Z" }),
      video("ccccccccccc", "live", { actualStartTime: "2026-12-01T10:05:00Z" }, false), video("ddddddddddd", "none", { actualStartTime: "2026-12-01T09:00:00Z", actualEndTime: "2026-12-01T09:30:00Z" })]);
    expect((await readUploadsLiveNow(url, { apiKey: "k", fetcher: run.fetcher }))?.lives.map(item => item.videoId)).toEqual(["bbbbbbbbbbb", "aaaaaaaaaaa"]);
    expect(run.asked.map(target => target.pathname.split("/").at(-1))).toEqual(["channels", "playlistItems", "videos"]);
  });
  it("keeps the usual six-video gallery, and lists finished broadcasts only for a page with its own limit", async () => {
    const rows = [video("aaaaaaaaaaa", "none"), video("ddddddddddd", "none", { actualStartTime: "2026-12-01T09:00:00Z", actualEndTime: "2026-12-01T09:30:00Z" }), video("bbbbbbbbbbb", "live", { actualStartTime: "2026-12-01T10:00:00Z" })];
    const usual = api(rows);
    expect((await readYouTubeUploads(url, { apiKey: "k", fetcher: usual.fetcher }))?.map(item => item.id)).toEqual(["youtube:aaaaaaaaaaa"]);
    expect(usual.asked[1]!.searchParams.get("maxResults")).toBe("6");
    expect(usual.asked[2]!.searchParams.has("fields")).toBe(false);
    const wide = api(rows);
    expect((await readYouTubeUploads(url, { apiKey: "k", fetcher: wide.fetcher, limit: 30 }))?.map(item => item.id).sort()).toEqual(["youtube:aaaaaaaaaaa", "youtube:ddddddddddd"]);
    expect(wide.asked[1]!.searchParams.get("maxResults")).toBe("30");
  });
  it("asks the shared observer only when the uploads show nothing, and keeps one answer for three minutes", async () => {
    let at = 0;
    const readUploads = vi.fn(async () => ({ lives: [] })), observe = vi.fn(async () => ({ state: "live" as const, observedAt: "", videoId: "eeeeeeeeeee", actualStartTime: "2026-12-01T10:00:00Z", title: "t" }));
    const read = createYouTubeLiveNowReader({ readUploads, observe, now: () => at });
    expect((await read(url)).map(item => item.videoId)).toEqual(["eeeeeeeeeee"]);
    await read(url);
    expect(readUploads).toHaveBeenCalledTimes(1);
    at = LIVE_NOW_FRESH_MS;
    await read(url);
    expect(readUploads).toHaveBeenCalledTimes(2);
  });
  it("shows no player when YouTube cannot answer", async () => {
    const read = createYouTubeLiveNowReader({ readUploads: async () => null, observe: async () => { throw new Error("x"); }, now: () => 0 });
    expect(await read(url)).toEqual([]);
  });
});
