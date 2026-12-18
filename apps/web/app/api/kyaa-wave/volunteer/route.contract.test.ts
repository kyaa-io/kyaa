import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key-0000", REQUEST_HASH_SECRET: "request-hash-test-secret" }) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/server/config/hosting", () => ({ isAwsHosting: () => false }));
import { POST } from "./route";

// Sample values only.
const body = { idempotencyKey: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", locale: "en", name: "Test Name", phone: "+82 10-1234-5678", email: "test@example.com", affiliation: "Test Org", sponsorIntent: false, sponsorAmount: null, consent: true };
const post = (value: unknown = body) => POST(new Request("https://kyaa.io/api/kyaa-wave/volunteer", { method: "POST", headers: { origin: "https://kyaa.io", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.1" }, body: JSON.stringify(value) }));
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("VERCEL", "1"); });

it("stores an application through the submit function and answers 202", async () => {
  rpc.mockResolvedValue({ data: true, error: null });
  const response = await post();
  expect(response.status).toBe(202);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(rpc).toHaveBeenCalledWith("submit_wave_volunteer_application", expect.objectContaining({ p_locale: "en", p_phone_e164: "+821012345678", p_sponsor_intent: false, p_consent: true }));
});

it("answers VOLUNTEER_NOT_OPEN before the migration is applied", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.submit_wave_volunteer_application" } });
  const response = await post();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: { code: "VOLUNTEER_NOT_OPEN" } });
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});

it("passes the donation amount to the submit function with a yes", async () => {
  rpc.mockResolvedValue({ data: true, error: null });
  expect((await post({ ...body, sponsorIntent: true, sponsorAmount: 35000 })).status).toBe(202);
  expect(rpc).toHaveBeenCalledWith("submit_wave_volunteer_application", expect.objectContaining({ p_sponsor_intent: true, p_sponsor_amount: 35000 }));
});

it("refuses an amount that does not match the answer without calling the database", async () => {
  expect((await post({ ...body, sponsorIntent: true, sponsorAmount: null })).status).toBe(400);
  expect((await post({ ...body, sponsorIntent: false, sponsorAmount: 1000 })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it("rejects an invalid body without calling the database", async () => {
  expect((await post({ ...body, consent: false })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
