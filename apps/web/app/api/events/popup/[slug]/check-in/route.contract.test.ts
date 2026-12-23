import { afterEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { POST } from "./route";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn(async (): Promise<unknown> => null) }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/fanpage/dependencies", () => ({
  createFanpageDependencies: () => ({
    rpc,
    authorize: async (header: string | null) => {
      if (header !== "Bearer member") throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Missing session");
      return { appUserId: "11111111-1111-4111-8111-111111111111" };
    },
    authorizeAdmin: async () => { throw new AuthError("ADMIN_REQUIRED" as never, 403, "Admin only"); },
  }),
}));
afterEach(() => vi.clearAllMocks());
const params = Promise.resolve({ slug: "fleno-holiday-2026" });
it("checks in only as the logged-in member", async () => {
  const body = JSON.stringify({ code: "AB7K", method: "code" });
  expect((await POST(new Request("https://kyaa.io/x", { method: "POST", body }), { params })).status).toBe(401);
  rpc.mockResolvedValueOnce({ status: "closed" });
  const response = await POST(new Request("https://kyaa.io/x", { method: "POST", headers: { authorization: "Bearer member" }, body }), { params });
  expect(await response.json()).toEqual({ status: "closed" });
  expect(rpc).toHaveBeenCalledWith("popup_stamp_check_in", { p_user: "11111111-1111-4111-8111-111111111111", p_slug: "fleno-holiday-2026", p_code: "AB7K", p_method: "code" });
});
