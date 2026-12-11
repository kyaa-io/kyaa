import { describe, expect, it } from "vitest";
import { collectYouTubeShorts, eligible, type Video } from "./collector";
const video: Video = { id: "abcdefghijk", snippet: { channelId: "UCabcdefghijklmnopqrstuv", title: " 원문 제목 그대로 ", publishedAt: "2026-11-15T00:00:00Z", liveBroadcastContent: "none" }, status: { privacyStatus: "public", embeddable: true }, contentDetails: { duration: "PT3M" } };
describe("Shorts collection", () => {
  it("accepts 3 minutes and rejects long, live, private and foreign videos", () => {
    expect(eligible(video, video.snippet.channelId)).toBe(true);
    expect(eligible({ ...video, contentDetails: { duration: "PT3M1S" } }, video.snippet.channelId)).toBe(false);
    expect(eligible({ ...video, liveStreamingDetails: {} }, video.snippet.channelId)).toBe(false);
    expect(eligible({ ...video, status: { privacyStatus: "private", embeddable: true } }, video.snippet.channelId)).toBe(false);
    expect(eligible(video, "other")).toBe(false);
  });
  it("stores the original title and hides a missing stale video", async () => {
    const saved: string[] = [], hidden: boolean[] = [];
    const payloads = [{ items: [{ id: video.snippet.channelId }] }, { items: [{ contentDetails: { videoId: video.id } }] }, { items: [video] }, { items: [] }];
    const result = await collectYouTubeShorts({ sources: async () => [{ celebrity_id: "a", url: `https://www.youtube.com/channel/${video.snippet.channelId}` }], stale: async () => [{ video_id: "missing0000x", celebrity_id: "a" }], save: async (_id, _url, item) => { saved.push(item.snippet.title); }, check: async (_id, unavailable) => { hidden.push(unavailable); } }, "key", async () => Response.json(payloads.shift()));
    expect(result).toEqual({ saved: 1, checked: 1, failed: 0, channels: [{ url: `https://www.youtube.com/channel/${video.snippet.channelId}`, status: "ok", saved: 1 }] });
    expect(saved).toEqual([video.snippet.title]); expect(hidden).toEqual([true]);
  });
  it("does not hide videos when the upstream fails", async () => {
    let writes = 0;
    const result = await collectYouTubeShorts({ sources: async () => [{ celebrity_id: "a", url: "https://www.youtube.com/@changha" }], stale: async () => [{ video_id: video.id, celebrity_id: "a" }], save: async () => { writes++; }, check: async () => { writes++; } }, "key", async () => new Response("", { status: 503 }));
    expect(result.failed).toBe(2); expect(writes).toBe(0);
    expect(result.channels).toEqual([{ url: "https://www.youtube.com/@changha", status: "failed", saved: 0, reason: "YOUTUBE_API_503_channels" }]);
  });
  it("names the one channel that failed and why while the other channels still save", async () => {
    const good = `https://www.youtube.com/channel/${video.snippet.channelId}`;
    const answers: Record<string, () => Response> = {
      "id=UCabcdefghijklmnopqrstuv": () => Response.json({ items: [{ id: video.snippet.channelId }] }),
      "gone": () => Response.json({ pageInfo: { totalResults: 0 } }),
      "quota": () => new Response("", { status: 403 }),
      playlistItems: () => Response.json({ items: [{ contentDetails: { videoId: video.id } }] }),
      videos: () => Response.json({ items: [video] }),
    };
    const result = await collectYouTubeShorts({ sources: async () => [{ celebrity_id: "a", url: good }, { celebrity_id: "b", url: "https://www.youtube.com/@gone" }, { celebrity_id: "c", url: "https://www.youtube.com/@quota" }, { celebrity_id: "d", url: "https://example.com/x" }],
      stale: async () => [], save: async () => {}, check: async () => {} }, "key",
      async input => { const url = String(input); return answers[Object.keys(answers).find(part => url.includes(part))!](); });
    expect(result.channels).toEqual([
      { url: good, status: "ok", saved: 1 },
      { url: "https://www.youtube.com/@gone", status: "failed", saved: 0, reason: "CHANNEL_NOT_FOUND" },
      { url: "https://www.youtube.com/@quota", status: "failed", saved: 0, reason: "YOUTUBE_API_403_channels" },
      { url: "https://example.com/x", status: "skipped", saved: 0, reason: "URL_UNSUPPORTED" },
    ]);
    expect(result.failed).toBe(2); expect(result.saved).toBe(1);
  });
});
