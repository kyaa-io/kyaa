import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
vi.mock("server-only", () => ({}));
const deps = vi.hoisted(() => ({ authorize: vi.fn(), rpc: vi.fn() }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => deps }));
vi.mock("@/server/dukjil/creator-id", () => ({
  resolveCreatorIds: async (slugs: string[]) => new Map(slugs.map((slug) => [slug, `id-${slug}`])),
}));
import { GET } from "./route";

beforeEach(() => vi.stubEnv("CHEMI_TAB", "true"));
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
const request = (headers: Record<string, string> = { authorization: "Bearer t" }) =>
  new Request("https://example.test/api/chemi/loop?p_user=other", { headers });

it("passes the SQL answer for the signed-in account only", async () => {
  deps.authorize.mockResolvedValue({ appUserId: "member" });
  // supabase/tests/chemi/result_loop.sql 에서 확인한 chemi_result_loop 응답 모양.
  const mine = {
    readings: [{ content: "fortune", character: "changha", readingId: "11111111-1111-4111-8111-111111111111" }],
    seen: [{ content: "fortune", character: "changha" }, { content: "run", character: "elina" }],
    rewardable: ["elina"],
  };
  deps.rpc.mockResolvedValue(mine);
  const response = await GET(request());
  expect(await response.json()).toEqual({ matchAvailable: true, ...mine });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(deps.rpc).toHaveBeenCalledWith("chemi_result_loop", {
    p_user: "member", p_creators: { changha: "id-changha", elina: "id-elina", yuna: "id-yuna" },
  });
});

it("accepts the empty answer of a member with no records", async () => {
  deps.authorize.mockResolvedValue({ appUserId: "member" });
  deps.rpc.mockResolvedValue({ readings: [], seen: [], rewardable: [] });
  expect(await (await GET(request())).json()).toEqual({ matchAvailable: true, readings: [], seen: [], rewardable: [] });
});

it("gives a guest only the open contents without reading any record", async () => {
  expect(await (await GET(request({}))).json()).toEqual({ matchAvailable: true, readings: [], seen: [], rewardable: [] });
  expect(deps.rpc).not.toHaveBeenCalled();
});

it("rejects a bad login, hides a broken answer and stays closed with the tab", async () => {
  deps.authorize.mockRejectedValueOnce(new AuthError("AUTHENTICATION_REQUIRED", 401, "Sign in"));
  expect((await GET(request())).status).toBe(401);
  deps.authorize.mockResolvedValue({ appUserId: "member" });
  deps.rpc.mockResolvedValue({ readings: [{ content: "other" }] });
  expect((await GET(request())).status).toBe(503);
  vi.stubEnv("CHEMI_TAB", "false");
  expect((await GET(request())).status).toBe(404);
});
