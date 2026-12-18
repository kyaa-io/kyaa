import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createVolunteerHandler, createVolunteerRepository, readVolunteerFormState } from "./volunteer-route";

// Sample values only; no real applicant data.
const input = { idempotencyKey: "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA", locale: "ko", name: "시험 이름", phone: "010-1234-5678", email: "TEST@example.com", affiliation: "시험 소속", sponsorIntent: true, sponsorAmount: 50000, consent: true };
const request = (body: unknown = input, headers: Record<string, string> = {}) => new Request("https://kyaa.io/api/kyaa-wave/volunteer", {
  method: "POST", headers: { origin: "https://kyaa.io", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.1", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
});
const setup = () => { const submit = vi.fn().mockResolvedValue(undefined); return { submit, handle: createVolunteerHandler({ repository: { submit }, secret: "test-secret-value", vercel: true }) }; };

describe("kyaa wave volunteer application API", () => {
  it("accepts a valid application without login and sends normalized values", async () => {
    const { submit, handle } = setup();
    const response = await handle(request());
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "accepted" });
    const args = submit.mock.calls[0][0];
    expect(args).toMatchObject({ p_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", p_locale: "ko", p_name: "시험 이름", p_phone_e164: "+821012345678", p_email: "test@example.com", p_affiliation: "시험 소속", p_sponsor_intent: true, p_sponsor_amount: 50000, p_consent: true });
    expect(args.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(args.p_payload_hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it.each([
    ["missing name", { ...input, name: " " }],
    ["letters in phone", { ...input, phone: "010-abcd-5678" }],
    ["invalid phone", { ...input, phone: "123" }],
    ["invalid email", { ...input, email: "not-an-email" }],
    ["missing affiliation", { ...input, affiliation: "" }],
    ["no sponsor choice", { ...input, sponsorIntent: undefined }],
    ["no consent", { ...input, consent: false }],
    ["control character", { ...input, name: "a\u0007b" }],
    ["long affiliation", { ...input, affiliation: "가".repeat(121) }],
    ["extra field", { ...input, extra: 1 }],
  ])("rejects %s", async (_, body) => {
    const { submit, handle } = setup();
    const response = await handle(request(body));
    expect(response.status).toBe(400);
    expect(submit).not.toHaveBeenCalled();
  });
  it("accepts the No answer and an 80-character name", async () => {
    const { submit, handle } = setup();
    expect((await handle(request({ ...input, sponsorIntent: false, sponsorAmount: null, name: "가".repeat(80) }))).status).toBe(202);
    expect(submit.mock.calls[0][0]).toMatchObject({ p_sponsor_intent: false, p_sponsor_amount: null });
  });
  it("rejects other origins and cross-site posts", async () => {
    const { handle } = setup();
    expect((await handle(request(input, { origin: "https://evil.example" }))).status).toBe(400);
    expect((await handle(request(input, { "sec-fetch-site": "cross-site" }))).status).toBe(400);
  });
  it("maps database errors and says when the table is not there yet", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const rpc = vi.fn();
    const handle = createVolunteerHandler({ repository: createVolunteerRepository({ rpc }), secret: "test-secret-value", vercel: true });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const missing = await handle(request());
    expect(missing.status).toBe(503);
    expect(await missing.json()).toEqual({ error: { code: "VOLUNTEER_NOT_OPEN" } });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "VOLUNTEER_RATE_LIMITED" } });
    expect((await handle(request())).status).toBe(429);
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "VOLUNTEER_CLOSED" } });
    expect((await handle(request())).status).toBe(410);
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect((await handle(request())).status).toBe(202);
    expect(rpc).toHaveBeenLastCalledWith("submit_wave_volunteer_application", expect.objectContaining({ p_name: "시험 이름" }));
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("volunteer form state", () => {
  it("is soon when the function is missing, logging the error", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readVolunteerFormState({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code: "PGRST202", message: "missing" } }) })).toBe("soon");
    expect(error).toHaveBeenCalledWith("wave_volunteer_applications_open failed", { code: "PGRST202", message: "missing" });
    error.mockRestore();
  });
  it("is open or closed from the database answer", async () => {
    expect(await readVolunteerFormState({ rpc: vi.fn().mockResolvedValue({ data: true, error: null }) })).toBe("open");
    expect(await readVolunteerFormState({ rpc: vi.fn().mockResolvedValue({ data: false, error: null }) })).toBe("closed");
  });
});
