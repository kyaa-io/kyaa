import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key-0000", REQUEST_HASH_SECRET: "request-hash-test-secret", NEXT_PUBLIC_APP_URL: "https://kyaa.io" }) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/server/config/hosting", () => ({ isAwsHosting: () => false }));
import { POST } from "./route";

// Sample values only.
const body = { idempotencyKey: "b1000000-0000-4000-8000-000000000001", locale: "ko", interest: "broadcast", company: "Sample Co", name: "Sample Person", email: "Test@Example.com", categories: ["kbeauty"], consent: true };
const post = (value: unknown = body, origin = "https://kyaa.io") => POST(new Request("https://kyaa.io/api/kpex/lead", { method: "POST", headers: { origin, "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.1" }, body: JSON.stringify(value) }));
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("VERCEL", "1"); });

it("stores an inquiry with a [KPEX] mail body and answers 202", async () => {
  rpc.mockResolvedValue({ data: "accepted", error: null });
  const response = await post();
  expect(response.status).toBe(202);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ status: "accepted" });
  const args = rpc.mock.calls[0]![1];
  expect(args).toMatchObject({ p_email: "test@example.com", p_interest: "broadcast", p_consent_version: "kpex-lead-2026-12" });
  expect(args.p_mail_message.startsWith("[KPEX] ")).toBe(true);
});

it("answers 200 for a repeat of the same inquiry", async () => {
  rpc.mockResolvedValue({ data: "duplicate", error: null });
  const response = await post();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "duplicate" });
});

it.each([["KPEX_NOT_OPEN", 404], ["INQUIRY_RATE_LIMITED", 429], ["INQUIRY_IDEMPOTENCY_CONFLICT", 409]])("maps %s", async (code, status) => {
  rpc.mockResolvedValue({ data: null, error: { message: code } });
  expect((await post()).status).toBe(status);
});

it("rejects a missing consent or another origin without calling the database", async () => {
  expect((await post({ ...body, consent: false })).status).toBe(400);
  expect((await post(body, "https://example.com")).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
