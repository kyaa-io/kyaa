import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
vi.mock("server-only", () => ({}));
import { AuthError } from "../../features/auth/domain/auth-errors";
import { adminItemSchema } from "@/features/post-items/domain/post-items";
import { createNoticeItemsHandlers } from "./notice-admin-handlers";

const channel = "10000000-0000-4000-8000-000000000001", notice = "20000000-0000-4000-8000-000000000002", appUserId = "30000000-0000-4000-8000-000000000003";
const context = { params: Promise.resolve({ id: channel, noticeId: notice }) };
const stored = { items: [] };
function handlers(role: "admin" | "viewer" = "admin") {
  const repository = { listItems: vi.fn().mockResolvedValue(stored), saveItems: vi.fn().mockResolvedValue(stored) };
  const authorize = vi.fn().mockResolvedValue({ role, appUserId, allowlistId: "40000000-0000-4000-8000-000000000004" });
  return { repository, authorize, api: createNoticeItemsHandlers(() => ({ repository, authorize })) };
}
const put = (body: unknown, search = "") => new Request(`https://admin.test/items${search}`, { method: "PUT", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(body) });
const item = { category: "fashion", name: "재킷", isPublic: false, isAd: false, creatorConfirmed: false };

describe("admin post items", () => {
  it("reads after authorizing the channel", async () => {
    const { api, repository, authorize } = handlers();
    expect((await api.GET(new Request("https://admin.test/items", { headers: { authorization: "Bearer t" } }), context)).status).toBe(200);
    expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ authorization: "Bearer t", celebrityId: channel }));
    expect(repository.listItems).toHaveBeenCalledWith(expect.objectContaining({ appUserId }), channel, notice, false);
  });
  it("returns 400 when the locked item rejects reused evidence", async () => {
    const { api, repository } = handlers();
    repository.saveItems.mockRejectedValue(new Error("NOTICE_ITEM_STALE_EVIDENCE"));
    const renamed = { ...item, id: notice, name: "새 재킷", isPublic: true, creatorConfirmed: true, sourceKind: "creator", creatorConfirmedNote: "이전 근거" };
    expect((await api.PUT(put({ items: [renamed] }, "?source=1"), context)).status).toBe(400);
    expect(repository.saveItems).toHaveBeenCalledOnce();
  });
  it("replaces the list with the checked input", async () => {
    const { api, repository } = handlers();
    expect((await api.PUT(put({ items: [item] }), context)).status).toBe(200);
    expect(repository.saveItems).toHaveBeenCalledWith(expect.objectContaining({ appUserId }), expect.any(String), channel, notice, [expect.objectContaining({ name: "재킷", brand: null, linkUrl: null })], false);
  });
  it("refuses a public item without the creator's confirmation and unknown fields", async () => {
    const { api, repository } = handlers();
    expect((await api.PUT(put({ items: [{ ...item, isPublic: true }] }), context)).status).toBe(400);
    expect((await api.PUT(put({ items: [{ ...item, updatedBy: "creator" }] }), context)).status).toBe(400);
    expect((await api.PUT(put({ items: [{ ...item, linkUrl: "http://shop.example" }] }), context)).status).toBe(400);
    expect(repository.saveItems).not.toHaveBeenCalled();
  });
  it("answers 401 for a caller who is not signed in and never reads", async () => {
    const { api, repository, authorize } = handlers();
    authorize.mockRejectedValue(new AuthError("AUTHENTICATION_REQUIRED", 401, "invalid"));
    expect((await api.GET(new Request("https://admin.test/items"), context)).status).toBe(401);
    expect(repository.listItems).not.toHaveBeenCalled();
  });
  it("rejects a malformed id before any lookup", async () => {
    const { api, authorize } = handlers();
    expect((await api.GET(new Request("https://admin.test/items"), { params: Promise.resolve({ id: "x", noticeId: notice }) })).status).toBe(400);
    expect(authorize).not.toHaveBeenCalled();
  });

  describe("photo keys", () => {
    const stored = { id: "50000000-0000-4000-8000-000000000005", category: "beauty", brand: null, name: "Serum", priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: false, sortOrder: 0, isPublic: false, creatorConfirmed: false, creatorConfirmedNote: null, updatedAt: "2026-12-29T10:00:00+09:00" };
    const photo = { imageUrl: "https://images.example/serum.jpg", imageSourceUrl: "https://shop.example/serum" };
    // The list schema an editor opened before photos existed parses with: strict, without the two photo keys.
    const previousSchema = z.object({ items: z.array(adminItemSchema.omit({ imageUrl: true, imageSourceUrl: true }).strict()) }).strict();
    const setup = () => {
      const all = handlers();
      all.repository.listItems.mockResolvedValue({ items: [{ ...stored, ...photo }] });
      all.repository.saveItems.mockResolvedValue({ items: [{ ...stored, ...photo }] });
      return all;
    };

    it("serves a creator row to strict pre-source editors on GET and PUT", async () => {
      const { api, repository } = handlers();
      const row = { ...stored, ...photo, sourceKind: "creator", creatorConfirmedNote: "Test evidence" };
      repository.listItems.mockResolvedValue({ items: [row] });
      repository.saveItems.mockResolvedValue({ items: [row] });
      const oldSchema = adminItemSchema.omit({ sourceKind: true }).strict();
      for (const query of ["?images=1", "?images=1&source=1"]) {
        const read = await (await api.GET(new Request("https://admin.test/items" + query), context)).json();
        const saved = await (await api.PUT(put({ items: [item] }, query), context)).json();
        const requested = query.includes("source=1");
        expect(repository.listItems.mock.calls.at(-1)?.at(-1)).toBe(requested);
        expect(repository.saveItems.mock.calls.at(-1)?.at(-1)).toBe(requested);
        for (const response of [read, saved]) {
          if (requested) expect(response.items[0]).toEqual(row);
          else expect(oldSchema.parse(response.items[0])).toEqual({ ...stored, ...photo, creatorConfirmedNote: "Test evidence" });
        }
      }
    });

    it("are left out for an editor that does not ask, on read and on save", async () => {
      const { api } = setup();
      const read = await (await api.GET(new Request("https://admin.test/items"), context)).json();
      const saved = await (await api.PUT(put({ items: [{ ...item, id: stored.id }] }), context)).json();
      expect(previousSchema.parse(read).items).toEqual([stored]);
      expect(previousSchema.parse(saved).items).toEqual([stored]);
    });
    it("are sent to an editor that asks", async () => {
      const { api } = setup();
      const read = await (await api.GET(new Request("https://admin.test/items?images=1"), context)).json();
      const saved = await (await api.PUT(put({ items: [item] }, "?images=1"), context)).json();
      expect(read.items[0]).toMatchObject(photo);
      expect(saved.items[0]).toMatchObject(photo);
    });
    it("stay unset in the save when the editor did not send them, so the stored photo is kept", async () => {
      const { api, repository } = setup();
      await api.PUT(put({ items: [{ ...item, id: stored.id }] }), context);
      const [row] = repository.saveItems.mock.calls[0][4];
      expect(JSON.parse(JSON.stringify(row))).not.toHaveProperty("imageUrl");
      expect(JSON.parse(JSON.stringify(row))).not.toHaveProperty("imageSourceUrl");
    });
    it("reach the save as empty when the editor cleared them", async () => {
      const { api, repository } = setup();
      await api.PUT(put({ items: [{ ...item, id: stored.id, imageUrl: "", imageSourceUrl: "" }] }, "?images=1"), context);
      expect(repository.saveItems.mock.calls[0][4][0]).toMatchObject({ imageUrl: null, imageSourceUrl: null });
    });
  });
});
