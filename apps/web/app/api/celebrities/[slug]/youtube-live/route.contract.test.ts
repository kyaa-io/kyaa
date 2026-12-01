import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import real from "@/server/commerce/__fixtures__/commerce-real-sql.json";
import { youtubeLiveResponseSchema, youtubeSettingsSchema } from "@/features/commerce/domain/commerce";
import { createCommerceHandlers } from "@/server/commerce/routes";

const lives = [{ videoId: "5UmkCFkSUpI", title: "라이브", startedAt: "2026-12-01T10:01:28+00:00" }, { videoId: "9E_zVM_xDWA", title: "실시간 스트림", startedAt: "2026-12-01T10:00:21+00:00" }];
function setup(settings: unknown) {
  const youtubeChannel = vi.fn(async () => "https://www.youtube.com/@tv-jg9bb"), liveNow = vi.fn(async () => lives);
  return { youtubeChannel, liveNow, handlers: createCommerceHandlers({ rpc: async () => settings, authorize: async () => ({ appUserId: "x" }), youtubeChannel, liveNow }) };
}
const request = new Request("https://kyaa.test/api/celebrities/leeyoonmi/youtube-live");

describe("GET /api/celebrities/[slug]/youtube-live", () => {
  it("answers every broadcast on air for a page that turned it on", async () => {
    const response = await setup(real.settings).handlers.youtubeLive(request, "leeyoonmi");
    const body = await response.json();
    expect(youtubeLiveResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({ lives });
  });
  it("never asks YouTube for a page without the setting", async () => {
    expect(youtubeSettingsSchema.safeParse(real.settingsDefault).success).toBe(true);
    const run = setup(real.settingsDefault);
    expect(await (await run.handlers.youtubeLive(request, "kara")).json()).toEqual({ lives: [] });
    expect(run.youtubeChannel).not.toHaveBeenCalled();
    expect(run.liveNow).not.toHaveBeenCalled();
  });
});
