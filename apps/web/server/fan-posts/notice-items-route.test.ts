import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AuthError } from "@/features/auth/domain/auth-errors";
import { createContentHandlers, type ContentDependencies } from "./routes";

const owner = "20000000-0000-4000-8000-000000000001";
function dependencies() {
  return { rpc: vi.fn(), authorize: vi.fn().mockResolvedValue({ appUserId: owner }), authorizeAdmin: vi.fn(), upload: vi.fn(), download: vi.fn(), translate: vi.fn(), translateTexts: vi.fn() } satisfies ContentDependencies;
}
const read = (authenticated = true) => new Request("https://byus.test/api/celebrities/artist/notices/post/items?locale=en", { headers: authenticated ? { authorization: "Bearer token" } : {} });
const empty = { items: [], editedAt: null, editedByKind: null, sourceUrl: null, sourcePlatform: null };

describe("post items read", () => {
  it("asks for the items as the verified reader and in the reader's language", async () => {
    const d = dependencies(), api = createContentHandlers(d);
    d.rpc.mockResolvedValue(empty);
    const response = await api.noticeItems(read(), "artist", "post");
    expect(response.status).toBe(200);
    expect(d.rpc).toHaveBeenCalledWith("read_notice_items", { p_app_user_id: owner, p_slug: "artist", p_notice_slug: "post", p_locale: "en" });
  });
  it("reads as a guest without a token", async () => {
    const d = dependencies(), api = createContentHandlers(d);
    d.rpc.mockResolvedValue(empty);
    expect((await api.noticeItems(read(false), "artist", "post")).status).toBe(200);
    expect(d.rpc).toHaveBeenCalledWith("read_notice_items", expect.objectContaining({ p_app_user_id: null }));
  });
  it("answers not found when the reader may not open the post", async () => {
    const d = dependencies(), api = createContentHandlers(d);
    d.rpc.mockResolvedValue(null);
    expect((await api.noticeItems(read(false), "artist", "members-only")).status).toBe(404);
  });
  it("never lets a row with a field the reader must not get through", async () => {
    const d = dependencies(), api = createContentHandlers(d);
    d.rpc.mockResolvedValue({ ...empty, creatorConfirmedNote: "x" });
    expect((await api.noticeItems(read(), "artist", "post")).status).toBeGreaterThanOrEqual(400);
  });
  it("does not read for a token that does not verify", async () => {
    const d = dependencies(), api = createContentHandlers(d);
    d.authorize.mockRejectedValue(new AuthError("AUTHENTICATION_REQUIRED", 401, "invalid"));
    expect((await api.noticeItems(read(), "artist", "post")).status).toBe(401);
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it("sends the photo key only to a reader that asks, so a tab opened before this release keeps its list", async () => {
    const d = dependencies(), api = createContentHandlers(d);
    const item = { id: "30000000-0000-4000-8000-000000000001", category: "beauty", brand: null, name: "Serum", priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: false, sortOrder: 0, imageUrl: "https://images.example/serum.jpg" };
    d.rpc.mockResolvedValue({ ...empty, items: [item] });
    const stale = await (await api.noticeItems(read(), "artist", "post")).json();
    expect(stale.items).toHaveLength(1);
    expect(stale.items[0]).not.toHaveProperty("imageUrl");
    const current = await (await api.noticeItems(new Request(`${read().url}&images=1`), "artist", "post")).json();
    expect(current.items[0].imageUrl).toBe(item.imageUrl);
  });
});
