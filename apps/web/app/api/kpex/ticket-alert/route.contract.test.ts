import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key-0000", REQUEST_HASH_SECRET: "request-hash-test-secret", NEXT_PUBLIC_APP_URL: "https://kyaa.io" }) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/server/config/hosting", () => ({ isAwsHosting: () => false }));
import { POST } from "./route";

// Sample values only.
const body = { locale: "en", email: "Test@Example.com", consent: true };
const post = (value: unknown = body) => POST(new Request("https://kyaa.io/api/kpex/ticket-alert", { method: "POST", headers: { origin: "https://kyaa.io", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.1" }, body: JSON.stringify(value) }));
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("VERCEL", "1"); });

it("stores an address through the submit function and answers 202", async () => {
  rpc.mockResolvedValue({ data: true, error: null });
  const response = await post();
  expect(response.status).toBe(202);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(rpc).toHaveBeenCalledWith("submit_kpex_ticket_alert", expect.objectContaining({ p_locale: "en", p_email: "test@example.com", p_consent: true, p_consent_version: "kpex-alert-2026-12" }));
});

it("answers 404 while the KPEX page is hidden", async () => {
  rpc.mockResolvedValue({ data: null, error: { message: "KPEX_NOT_OPEN" } });
  const response = await post();
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: { code: "KPEX_NOT_OPEN" } });
});

it("answers 404 before the migration is applied", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.submit_kpex_ticket_alert" } });
  expect((await post()).status).toBe(404);
  log.mockRestore();
});

it("rejects a missing consent without calling the database", async () => {
  expect((await post({ ...body, consent: false })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
