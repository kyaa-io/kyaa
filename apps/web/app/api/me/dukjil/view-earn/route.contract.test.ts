import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rpc: vi.fn(), authorize: vi.fn() }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => state }));
import { AuthError } from "@/features/auth/domain/auth-errors";
import { POST } from "./route";

const member = "11130000-0000-4000-8000-000000000002", id = "a1000000-0000-4000-8000-000000000001";
const post = (body: unknown) => POST(new Request("https://kyaa.test/api/me/dukjil/view-earn", { method: "POST", headers: { authorization: "Bearer valid" }, body: JSON.stringify(body) }));
// The shapes record_view_room_earn answers (supabase/tests/view_room_earn.sql).
const answers = [
  { points: 1, stampId: null, capped: false, reason: null, replayed: false },
  { points: 1, stampId: null, capped: false, reason: null, replayed: true },
  { points: 0, stampId: null, capped: true, reason: "POINT_CAP", replayed: false },
  { points: 0, stampId: null, capped: false, reason: "ACCOUNT_EXCLUDED", replayed: false },
];

beforeEach(() => { vi.clearAllMocks(); state.authorize.mockResolvedValue({ appUserId: member }); });

describe("POST /api/me/dukjil/view-earn", () => {
  it.each([["fan_post", "view_fan_post"], ["notice", "view_notice"], ["home_notice", "view_home_notice"], ["group_post", "view_group_post"], ["short", "view_short"], ["chat_room", "room_enter"]])(
    "%s asks the database as %s for the signed-in member only", async (kind, action) => {
      state.rpc.mockResolvedValue(answers[0]);
      const response = await post({ kind, id });
      expect([response.status, await response.json(), response.headers.get("cache-control")]).toEqual([200, answers[0], "private, no-store"]);
      expect(state.rpc).toHaveBeenCalledExactlyOnceWith("record_view_room_earn", { p_actor: member, p_action: action, p_source: id });
    });
  it.each(answers)("passes the database answer %o through", async (answer) => {
    state.rpc.mockResolvedValue(answer);
    expect(await (await post({ kind: "fan_post", id })).json()).toEqual(answer);
  });
  // A caller cannot name a chat message, an action, an amount or another member.
  it.each([{ kind: "room_chat", id }, { kind: "view_fan_post", id }, { kind: "fan_post", id: "1" }, { kind: "fan_post", id, points: 5 }, { kind: "fan_post", id, actor: id }, {}])(
    "refuses %o before the database", async (body) => {
      expect((await post(body)).status).toBe(400);
      expect(state.rpc).not.toHaveBeenCalled();
    });
  it("needs a signed-in member", async () => {
    state.authorize.mockRejectedValueOnce(new AuthError("AUTHENTICATION_REQUIRED", 401, "no token"));
    expect((await post({ kind: "fan_post", id })).status).toBe(401);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
