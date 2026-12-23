import { afterEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { popupStampShareSchema } from "@/features/popup-stamp/domain/popup-stamp";
import { POST } from "./route";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn(async (): Promise<unknown> => null) }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/fanpage/dependencies", () => ({
  createFanpageDependencies: () => ({
    rpc,
    resolveCreatorId: async () => "22222222-2222-4222-8222-222222222222",
    authorize: async (header: string | null) => {
      if (header !== "Bearer member") throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Missing session");
      return { appUserId: "11111111-1111-4111-8111-111111111111" };
    },
    authorizeAdmin: async () => { throw new AuthError("ADMIN_REQUIRED" as never, 403, "Admin only"); },
  }),
}));
afterEach(() => vi.clearAllMocks());
const params = Promise.resolve({ slug: "fleno-holiday-2026" });
const state = { slug: "fleno-holiday-2026", title: "T", venue: { ko: "a", en: "b" }, hours: "11:00–19:00", startsAt: "2026-12-24T02:00:00Z", endsAt: "2026-12-27T10:00:00Z", announceOn: "2026-12-29", noticeSlug: null, posterUrl: null, hostPageSlug: "fleno", booths: [], prizes: [], entered: null };
it("pays the share policy once per Seoul day through the host fan page, members only", async () => {
  expect((await POST(new Request("https://kyaa.io/x", { method: "POST" }), { params })).status).toBe(401);
  rpc.mockResolvedValueOnce(state).mockResolvedValueOnce({ points: 10, stampId: null, capped: false, reason: null, replayed: false });
  const response = await POST(new Request("https://kyaa.io/x", { method: "POST", headers: { authorization: "Bearer member" } }), { params });
  const body = popupStampShareSchema.parse(await response.json());
  expect(body.reward?.points).toBe(10);
  expect(rpc).toHaveBeenLastCalledWith("record_dukjil_action", expect.objectContaining({ p_action_key: "share", p_celebrity: "22222222-2222-4222-8222-222222222222", p_source_key: expect.stringMatching(/^popup-share:fleno-holiday-2026:\d{4}-\d{2}-\d{2}$/) }));
});
