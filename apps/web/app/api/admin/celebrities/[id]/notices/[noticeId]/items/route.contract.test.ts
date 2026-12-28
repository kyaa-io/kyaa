import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ listItems: vi.fn(), saveItems: vi.fn(), authorize: vi.fn() }));
vi.mock("@/server/notice/notice-dependencies", () => ({ createNoticeDependencies: () => ({ repository: { listItems: state.listItems, saveItems: state.saveItems }, authorize: state.authorize }) }));
import * as route from "./route";

const channel = "10000000-0000-4000-8000-000000000001", notice = "20000000-0000-4000-8000-000000000002";
const context = { params: Promise.resolve({ id: channel, noticeId: notice }) };
beforeEach(() => { vi.clearAllMocks(); state.authorize.mockResolvedValue({ role: "admin", appUserId: "30000000-0000-4000-8000-000000000003", allowlistId: "40000000-0000-4000-8000-000000000004" }); state.listItems.mockResolvedValue({ items: [] }); });

it("only reads and replaces", () => {
  expect(Object.keys(route).filter(name => ["POST", "PATCH", "DELETE"].includes(name))).toEqual([]);
});
it("authorizes the channel before it reads", async () => {
  expect((await route.GET(new Request("https://kyaa.test/x", { headers: { authorization: "Bearer fixture" } }), context)).status).toBe(200);
  expect(state.authorize).toHaveBeenCalledWith(expect.objectContaining({ authorization: "Bearer fixture" }));
  expect(state.listItems).toHaveBeenCalled();
});
