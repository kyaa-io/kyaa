import { afterEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { GET, POST } from "./route";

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
it("keeps booth codes and the draw away from non-admins", async () => {
  expect((await GET(new Request("https://kyaa.io/x", { headers: { authorization: "Bearer member" } }), { params })).status).toBe(403);
  expect((await POST(new Request("https://kyaa.io/x", { method: "POST", headers: { authorization: "Bearer member" }, body: '{"action":"draw"}' }), { params })).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
