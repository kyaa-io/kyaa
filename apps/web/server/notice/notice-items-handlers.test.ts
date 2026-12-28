import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AuthError } from "../../features/auth/domain/auth-errors";
import { createNoticeItemsHandlers } from "./notice-admin-handlers";

const channel = "10000000-0000-4000-8000-000000000001", notice = "20000000-0000-4000-8000-000000000002", appUserId = "30000000-0000-4000-8000-000000000003";
const context = { params: Promise.resolve({ id: channel, noticeId: notice }) };
const stored = { items: [] };
function handlers(role: "admin" | "viewer" = "admin") {
  const repository = { listItems: vi.fn().mockResolvedValue(stored), saveItems: vi.fn().mockResolvedValue(stored) };
  const authorize = vi.fn().mockResolvedValue({ role, appUserId, allowlistId: "40000000-0000-4000-8000-000000000004" });
  return { repository, authorize, api: createNoticeItemsHandlers(() => ({ repository, authorize })) };
}
const put = (body: unknown) => new Request("https://admin.test/items", { method: "PUT", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(body) });
const item = { category: "fashion", name: "재킷", isPublic: false, isAd: false, creatorConfirmed: false };

describe("admin post items", () => {
  it("reads after authorizing the channel", async () => {
    const { api, repository, authorize } = handlers();
    expect((await api.GET(new Request("https://admin.test/items", { headers: { authorization: "Bearer t" } }), context)).status).toBe(200);
    expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ authorization: "Bearer t", celebrityId: channel }));
    expect(repository.listItems).toHaveBeenCalledWith(expect.objectContaining({ appUserId }), channel, notice);
  });
  it("replaces the list with the checked input", async () => {
    const { api, repository } = handlers();
    expect((await api.PUT(put({ items: [item] }), context)).status).toBe(200);
    expect(repository.saveItems).toHaveBeenCalledWith(expect.objectContaining({ appUserId }), expect.any(String), channel, notice, [expect.objectContaining({ name: "재킷", brand: null, linkUrl: null })]);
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
});
