import { beforeEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rpc: vi.fn(), authorize: vi.fn() }));
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => state }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => state }));
import { GET } from "./route";

const id = "a0000000-0000-4000-8000-000000000002", owner = "a0000000-0000-4000-8000-000000000001", context = { params: Promise.resolve({ id }) };
const request = (authorization?: string) => new Request(`https://kyaa.test/api/posts/${id}/neighbors?locale=ko`, { headers: authorization ? { authorization } : {} });
let wave = false;
beforeEach(() => {
  vi.clearAllMocks(); wave = false;
  state.authorize.mockResolvedValue({ appUserId: owner });
  state.rpc.mockImplementation(async (name: string) => name === "is_kyaa_wave_resource" ? wave : { newer: null, older: null });
});

it("reads as a guest without authorizing and answers the response schema", async () => {
  const response = await GET(request(), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ newer: null, older: null });
  expect(state.authorize).not.toHaveBeenCalled();
  expect(state.rpc).toHaveBeenLastCalledWith("read_fan_post_neighbors", { p_app_user_id: null, p_post_id: id, p_locale: "ko" });
});
it("keeps a bad session and a Wave post without a session away from the read", async () => {
  state.authorize.mockRejectedValue(new AuthError("AUTHENTICATION_REQUIRED", 401, "expired"));
  expect((await GET(request("Bearer expired"), context)).status).toBe(401);
  wave = true;
  expect((await GET(request(), context)).status).toBe(401);
  expect(state.rpc.mock.calls.filter(([name]) => name === "read_fan_post_neighbors")).toHaveLength(0);
});
