import { afterEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
import sqlAnswer from "@/server/popup-stamp/popup-stamp-sql-response.json";
import { GET } from "./route";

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
it("serves the public tour without booth codes", async () => {
  rpc.mockResolvedValueOnce(sqlAnswer.guest);
  const response = await GET(new Request("https://kyaa.io/api/events/popup/fleno-holiday-2026"), { params });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(JSON.stringify(await response.json())).not.toMatch(/"code"/);
});
