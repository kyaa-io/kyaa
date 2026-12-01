import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import real from "@/server/commerce/__fixtures__/commerce-real-sql.json";
import { youtubeLiveResponseSchema, youtubeSettingsSchema } from "@/features/commerce/domain/commerce";
import { createCommerceHandlers } from "@/server/commerce/routes";

const live = { videoId: "5UmkCFkSUpI", title: "라이브", startedAt: "2026-12-01T10:01:28+00:00" };
function setup(settings: unknown) {
  const youtubeChannel = vi.fn(async () => "https://www.youtube.com/@tv-jg9bb"), liveNow = vi.fn(async () => live);
  return { youtubeChannel, liveNow, handlers: createCommerceHandlers({ rpc: async () => settings, authorize: async () => ({ appUserId: "x" }), youtubeChannel, liveNow }) };
}
const request = new Request("https://kyaa.test/api/celebrities/leeyoonmi/youtube-live");

describe("GET /api/celebrities/[slug]/youtube-live", () => {
  it("answers the live broadcast of a page that turned it on", async () => {
    const response = await setup(real.settings).handlers.youtubeLive(request, "leeyoonmi");
    const body = await response.json();
    expect(youtubeLiveResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toEqual({ live });
  });
  it("never asks YouTube for a page without the setting", async () => {
    expect(youtubeSettingsSchema.safeParse(real.settingsDefault).success).toBe(true);
    const run = setup(real.settingsDefault);
    expect(await (await run.handlers.youtubeLive(request, "kara")).json()).toEqual({ live: null });
    expect(run.youtubeChannel).not.toHaveBeenCalled();
    expect(run.liveNow).not.toHaveBeenCalled();
  });
});
