import { afterEach, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/server/dukjil/creator-id", () => ({ resolveCreatorId: async () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("@/server/fanpage/dependencies", () => ({
  createFanpageDependencies: () => ({ authorize: async () => ({ appUserId: "22222222-2222-4222-8222-222222222222" }), rpc }),
}));
const { POST } = await import("@/app/api/chemi/readings/route");

afterEach(() => { rpc.mockReset(); vi.unstubAllEnvs(); });

// K-3e5430: 저장하지 않는 임시 상대 궁합은 없다. 궁합은 저장된 상대(partnerId)로만 계산하고, 상대 없는 요청은 아무것도 쓰기 전에 거절한다.
it.each([
  ["saju", "compat"],
  ["star", "compat"],
  ["fortune", "friend_today"],
])("%s %s 요청에 partnerId 가 없으면 400 으로 거절하고 서버에 아무것도 쓰지 않는다", async (content, kind) => {
  vi.stubEnv("CHEMI_TAB", "true");
  const response = await POST(new Request("http://localhost/api/chemi/readings", {
    method: "POST",
    headers: { authorization: "Bearer test" },
    body: JSON.stringify({ content, kind, character: "dosa", partner: { birthDate: "2000-01-01", calendar: "solar" } }),
  }));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: { code: "CHEMI_INVALID" } });
  expect(rpc).not.toHaveBeenCalled();
});
