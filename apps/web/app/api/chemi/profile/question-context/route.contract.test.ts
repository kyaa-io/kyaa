import { afterEach, expect, it, vi } from "vitest";
import { DELETE, PUT } from "./route";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/fanpage/dependencies", () => ({
  createFanpageDependencies: () => ({ rpc, authorize: async () => ({ appUserId: "member" }) }),
}));

afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); });

const request = (method: string, body?: unknown) => new Request("https://localhost/api/chemi/profile/question-context", {
  method,
  headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

it("requires explicit consent and a status that matches the question topic", async () => {
  vi.stubEnv("APP_ENV", "dev");
  vi.stubEnv("CHEMI_TAB", "true");
  expect((await PUT(request("PUT", { topic: "love", value: "single" }))).status).toBe(400);
  expect((await PUT(request("PUT", { topic: "work", value: "single", consent: true }))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({});
  expect((await PUT(request("PUT", { topic: "love", value: "single", consent: true }))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("chemi_optional_question_context", {
    p_user: "member", p_action: "save", p_topic: "love", p_value: "single",
  });
});

it("closes intake in production and permits a member to delete their optional information", async () => {
  vi.stubEnv("APP_ENV", "prod");
  vi.stubEnv("CHEMI_TAB", "true");
  expect((await PUT(request("PUT", { topic: "love", value: "single", consent: true }))).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({});
  expect((await DELETE(request("DELETE"))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("chemi_optional_question_context", {
    p_user: "member", p_action: "delete", p_topic: null, p_value: null,
  });
});
