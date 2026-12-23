import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AuthError } from "@/features/auth/domain/auth-errors";
import { popupStampCheckInSchema, popupStampStateSchema } from "@/features/popup-stamp/domain/popup-stamp";
import { createPopupStampHandlers } from "./routes";
// Answers of the real functions on the local database (migration 20270120372000), saved once: a visitor, a member with all
// five stamps, and a repeated code. They contain no booth codes.
import sqlAnswer from "./popup-stamp-sql-response.json";

const member = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn();
const authorize = vi.fn(async (header: string | null) => {
  if (header !== "Bearer valid") throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Log in");
  return { appUserId: member };
});
const authorizeAdmin = vi.fn(async (header: string | null) => {
  if (header !== "Bearer admin") throw new AuthError("ADMIN_REQUIRED" as never, 403, "Admin");
  return { appUserId: member, allowlistId: "22222222-2222-4222-8222-222222222222", email: "a@kyaa.io", role: "owner" as never };
});
const api = createPopupStampHandlers({ rpc, authorize, authorizeAdmin });
const url = "https://kyaa.io/api/events/popup/fleno-holiday-2026";
const post = (body: unknown, authorization: string | null = "Bearer valid") =>
  new Request(`${url}/check-in`, { method: "POST", headers: authorization ? { authorization } : {}, body: JSON.stringify(body) });

describe("pop-up stamp routes", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("passes the real SQL answers through the route schemas", () => {
    expect(popupStampStateSchema.parse(sqlAnswer.guest).entered).toBeNull();
    const state = popupStampStateSchema.parse(sqlAnswer.member);
    expect(state.entered).toBe(true);
    expect(state.booths.every(booth => booth.checkedAt)).toBe(true);
    expect(JSON.stringify(sqlAnswer.guest)).not.toMatch(/"code"/);
    expect(popupStampCheckInSchema.parse(sqlAnswer.checkIn).status).toBe("already");
  });

  it("serves the public page without a member and the member's stamps with one", async () => {
    rpc.mockResolvedValueOnce(sqlAnswer.guest).mockResolvedValueOnce(sqlAnswer.member);
    const guest = await api.state(new Request(url), "fleno-holiday-2026");
    expect(guest.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("popup_stamp_state", { p_user: null, p_slug: "fleno-holiday-2026" });
    const signed = await api.state(new Request(url, { headers: { authorization: "Bearer valid" } }), "fleno-holiday-2026");
    expect((await signed.json()).entered).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("popup_stamp_state", { p_user: member, p_slug: "fleno-holiday-2026" });
  });

  it("answers 404 for a tour that does not exist and 400 for a bad slug", async () => {
    rpc.mockResolvedValueOnce(null);
    expect((await api.state(new Request(url), "nope")).status).toBe(404);
    expect((await api.state(new Request(url), "../x")).status).toBe(400);
  });

  it("needs a login to check in, and never reaches the database without one", async () => {
    expect((await api.checkIn(post({ code: "ABCD", method: "code" }, null), "fleno-holiday-2026")).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([{ code: "AB", method: "code" }, { code: "ABC0", method: "code" }, { code: "ABCD", method: "nfc" }, { code: "ABCD", method: "code", appUserId: member }])(
    "rejects %j before the database", async body => {
      expect((await api.checkIn(post(body), "fleno-holiday-2026")).status).toBe(400);
      expect(rpc).not.toHaveBeenCalled();
    });

  it("sends the normalized code with the member taken from the session", async () => {
    rpc.mockResolvedValueOnce({ status: "wrong_code", attemptsLeft: 6 });
    const response = await api.checkIn(post({ code: " abcd ", method: "qr" }), "fleno-holiday-2026");
    expect(await response.json()).toEqual({ status: "wrong_code", attemptsLeft: 6 });
    expect(rpc).toHaveBeenCalledWith("popup_stamp_check_in", { p_user: member, p_slug: "fleno-holiday-2026", p_code: "ABCD", p_method: "qr" });
  });

  it("keeps the admin view and the draw to admins", async () => {
    expect((await api.adminRead(new Request(`${url}/admin`, { headers: { authorization: "Bearer valid" } }), "fleno-holiday-2026")).status).toBe(403);
    expect((await api.adminDraw(new Request(`${url}/admin`, { method: "POST", headers: { authorization: "Bearer valid" }, body: '{"action":"draw"}' }), "fleno-holiday-2026")).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reports a draw before the end as a conflict", async () => {
    rpc.mockRejectedValueOnce(new Error("POPUP_STAMP_NOT_ENDED"));
    const response = await api.adminDraw(new Request(`${url}/admin`, { method: "POST", headers: { authorization: "Bearer admin" }, body: '{"action":"draw"}' }), "fleno-holiday-2026");
    expect(response.status).toBe(409);
  });
});
