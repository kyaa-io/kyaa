import { describe, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { createHomeNoticeParticipationHandlers } from "./home-notice-participation-routes";
vi.mock("server-only", () => ({}));
const owner = "a0000000-0000-4000-8000-000000000001", id = "b0000000-0000-4000-8000-000000000001";
const state = { reaction: null, likeCount: 3, dislikeCount: null, commentCount: 1 };
const comment = { id, body: "감사합니다.", revision: 1, createdAt: "2026-11-10T00:00:00Z", isOwner: true, author: { nickname: "팬", avatarUrl: "/images/avatars/star-pink.webp" } };
function setup(value: unknown = state, now = Date.parse("2026-12-21T15:00:00+09:00")) {
  const rpc = vi.fn().mockResolvedValue(value);
  const authorize = vi.fn(async (header: string | null) => { if (header !== "Bearer fixture") throw new AuthError("AUTHENTICATION_REQUIRED", 401, "missing"); return { appUserId: owner }; });
  return { rpc, authorize, h: createHomeNoticeParticipationHandlers({ rpc, authorize, now: () => now }) };
}
const request = (method = "GET", body?: unknown, authenticated = true, query = "") => new Request(`https://kyaa.test/api/notices/service-guide${query}`, { method, headers: { ...(authenticated ? { authorization: "Bearer fixture" } : {}), "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
describe("home CMS notice participation", () => {
  it("permits guest reads without authentication and forbids caching personal state", async () => {
    const { h, rpc, authorize } = setup();
    const response = await h.participation(request("GET", undefined, false), "service-guide");
    expect(await response.json()).toEqual(state);
    expect(authorize).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("read_home_notice_participation", { p_slug: "service-guide", p_app_user_id: null });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("vary")).toBe("Authorization");
  });
  it("rejects invalid credentials on reads and all anonymous writes before an RPC", async () => {
    const { h, rpc } = setup();
    const invalid = new Request("https://kyaa.test", { headers: { authorization: "Bearer expired" } });
    expect((await h.participation(invalid, "service-guide")).status).toBe(401);
    expect((await h.comments(request("POST", { body: "a", idempotencyKey: id }, false), "service-guide")).status).toBe(401);
    expect((await h.reaction(request("PUT", { reaction: "like" }, false), "service-guide")).status).toBe(401);
    expect((await h.removeComment(request("DELETE", undefined, false), id)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("uses the authenticated owner and preserves the retry key while trimming the body", async () => {
    const { h, rpc } = setup({ id, revision: 1, replayed: true });
    const response = await h.comments(request("POST", { body: " 감사합니다. ", idempotencyKey: id }), "service-guide");
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("post_home_notice_comment", { p_slug: "service-guide", p_app_user_id: owner, p_body: "감사합니다.", p_idempotency_key: id });
    expect(await response.json()).toMatchObject({ replayed: true });
  });
  it.each([{ body: " ", idempotencyKey: id }, { body: "a".repeat(1001), idempotencyKey: id }, { body: "a", idempotencyKey: id, appUserId: id }, { body: "a", idempotencyKey: id, parentId: id }])("rejects malformed comment input %#", async body => {
    const { h, rpc } = setup();
    expect((await h.comments(request("POST", body), "service-guide")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rejects an oversized body before writing", async () => {
    const { h, rpc } = setup();
    expect((await h.comments(request("POST", { body: "a".repeat(9000), idempotencyKey: id }), "service-guide")).status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each(["like", "dislike", "none"])("passes the explicit %s choice, never a public dislike count", async reaction => {
    const { h, rpc } = setup();
    expect((await h.reaction(request("PUT", { reaction }), "service-guide")).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("set_home_notice_reaction", { p_slug: "service-guide", p_app_user_id: owner, p_reaction: reaction });
    const leaked = setup({ ...state, dislikeCount: 9 });
    const response = await leaked.h.participation(request(), "service-guide");
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("dislikeCount");
  });
  it("pays the fan board's like and comment points only on a pop-up tour's notice, through its host fan page", async () => {
    const answers = (host: string | null) => vi.fn(async (name: string) => ({
      set_home_notice_reaction: { ...state, reaction: "like" }, post_home_notice_comment: { id, revision: 1, replayed: false },
      popup_stamp_notice_host: host, record_dukjil_action: { points: name === "record_dukjil_action" ? 1 : 0, stampId: null, capped: false, reason: null, replayed: false },
    } as Record<string, unknown>)[name] ?? null);
    const authorize = async () => ({ appUserId: owner });
    const rpc = answers("fleno");
    const h = createHomeNoticeParticipationHandlers({ rpc, authorize, resolveCreatorId: async () => "c0000000-0000-4000-8000-000000000001" } as Parameters<typeof createHomeNoticeParticipationHandlers>[0]);
    expect(await (await h.reaction(request("PUT", { reaction: "like" }), "fleno-popup")).json()).toMatchObject({ reward: { points: 1, stamps: 0 } });
    expect(rpc).toHaveBeenLastCalledWith("record_dukjil_action", expect.objectContaining({ p_action_key: "reaction", p_source_key: "home-notice-reaction:fleno-popup", p_celebrity: "c0000000-0000-4000-8000-000000000001" }));
    await h.comments(request("POST", { body: "응모했어요 기대돼요", idempotencyKey: id }), "fleno-popup");
    expect(rpc).toHaveBeenLastCalledWith("record_dukjil_action", expect.objectContaining({ p_action_key: "comment", p_source_key: id }));
    const plain = answers(null);
    const other = createHomeNoticeParticipationHandlers({ rpc: plain, authorize });
    expect(await (await other.reaction(request("PUT", { reaction: "like" }), "service-guide")).json()).not.toHaveProperty("reward");
    expect(plain.mock.calls.map(([name]) => name)).not.toContain("record_dukjil_action");
  });
  it("never takes a like back on the kyaa wave round 2 notice, whatever the client sends", async () => {
    const { h, rpc } = setup();
    for (const body of [{ reaction: "none" }, { reaction: "dislike" }, { liked: false }]) {
      const response = await h.reaction(request("PUT", body), "kyaa-wave-volunteer-2");
      expect(response.status).toBe(409);
    }
    expect(rpc).not.toHaveBeenCalled();
    expect((await h.reaction(request("PUT", { reaction: "like" }), "kyaa-wave-volunteer-2")).status).toBe(200);
    expect((await h.reaction(request("PUT", { liked: true }), "kyaa-wave-volunteer-2")).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("set_home_notice_reaction", { p_slug: "kyaa-wave-volunteer-2", p_app_user_id: owner, p_reaction: "like" });
    expect((await h.reaction(request("PUT", { reaction: "none" }, false), "kyaa-wave-volunteer-2")).status).toBe(401);
  });
  it("takes round 2 likes until 1/25 ends in Seoul and refuses them after, leaving other notices alone", async () => {
    const last = setup(state, Date.parse("2027-01-25T23:59:59+09:00"));
    expect((await last.h.reaction(request("PUT", { reaction: "like" }), "kyaa-wave-volunteer-2")).status).toBe(200);
    const after = setup(state, Date.parse("2027-01-26T00:00:00+09:00"));
    expect((await after.h.reaction(request("PUT", { reaction: "like" }), "kyaa-wave-volunteer-2")).status).toBe(409);
    expect(after.rpc).not.toHaveBeenCalled();
    expect((await after.h.reaction(request("PUT", { reaction: "like" }), "service-guide")).status).toBe(200);
  });
  it("builds and checks the keyset cursor without exposing owner ids", async () => {
    const { h, rpc } = setup({ items: [comment], hasMore: true });
    const response = await h.comments(request(), "service-guide");
    const page = await response.json();
    expect(page.items).toEqual([comment]);
    expect(JSON.parse(Buffer.from(page.nextCursor, "base64url").toString())).toEqual({ at: comment.createdAt, id });
    await h.comments(request("GET", undefined, true, `?locale=en&cursor=${page.nextCursor}`), "service-guide");
    expect(rpc).toHaveBeenLastCalledWith("read_home_notice_comments", expect.objectContaining({ p_before: comment.createdAt, p_before_id: id, p_locale: "en" }));
    rpc.mockClear();
    expect((await h.comments(request("GET", undefined, true, "?cursor=bad"), "service-guide")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([["FAN_WEB_NOT_FOUND",404],["FAN_WEB_FORBIDDEN",403],["FAN_WEB_CONFLICT",409],["FAN_WEB_RATE_LIMITED",429],["database private details",503]] as const)("maps %s without leaking implementation errors", async (code, status) => {
    const { h, rpc } = setup(); rpc.mockRejectedValue(new Error(code));
    const response = await h.removeComment(request("DELETE"), id);
    expect(response.status).toBe(status);
    expect(rpc).toHaveBeenCalledWith("remove_home_notice_comment", { p_comment_id: id, p_app_user_id: owner });
    if (status === 503) expect(JSON.stringify(await response.json())).not.toContain(code);
  });
});
