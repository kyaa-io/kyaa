import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rpc: vi.fn(), authorize: vi.fn() }));
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => state }));
import * as route from "./route";

const owner = "a0000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ slug: "elina", noticeSlug: "artist-news" }) };
const request = (authenticated = true) => new Request("https://kyaa.test/api/celebrities/elina/notices/artist-news/items?locale=ko", { headers: authenticated ? { authorization: "Bearer fixture" } : {} });
const empty = { items: [], editedAt: null, editedByKind: null, sourceUrl: null, sourcePlatform: null };
beforeEach(() => { vi.clearAllMocks(); state.authorize.mockResolvedValue({ appUserId: owner }); });

it("only answers GET", () => {
  expect(Object.keys(route).filter(name => ["POST", "PUT", "PATCH", "DELETE"].includes(name))).toEqual([]);
});
it("reads the items as the verified reader", async () => {
  state.rpc.mockResolvedValue(empty);
  const response = await route.GET(request(), context);
  expect(response.status).toBe(200);
  expect(state.rpc).toHaveBeenCalledWith("read_notice_items", { p_app_user_id: owner, p_slug: "elina", p_notice_slug: "artist-news", p_locale: "ko" });
});
it("answers 404 for a post the reader may not open, the same as an unknown post", async () => {
  state.rpc.mockResolvedValue(null);
  expect((await route.GET(request(false), context)).status).toBe(404);
});
