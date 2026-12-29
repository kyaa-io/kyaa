import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createKpexAlertHandler, createKpexAlertRepository, KpexAlertError } from "./ticket-alert-route";

// Sample values only; no real address.
const input = { locale: "en", email: "Sample@Example.com", consent: true };
const request = (body: unknown = input, headers: Record<string, string> = {}) => new Request("https://kyaa.io/api/kpex/ticket-alert", {
  method: "POST", headers: { origin: "https://kyaa.io", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.1", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
});
const setup = () => { const submit = vi.fn().mockResolvedValue(undefined); return { submit, handle: createKpexAlertHandler({ repository: { submit }, secret: "test-secret-value", vercel: true }) }; };

describe("KPEX ticket alert API", () => {
  it("accepts an address with consent and sends the lowercased address, consent version and a hashed ip", async () => {
    const { submit, handle } = setup();
    const response = await handle(request());
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "accepted" });
    const args = submit.mock.calls[0][0];
    expect(args).toMatchObject({ p_locale: "en", p_email: "sample@example.com", p_consent: true, p_consent_version: "kpex-alert-2026-12" });
    expect(args.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(args)).not.toContain("192.0.2.1");
  });
  it.each([
    ["no consent", { ...input, consent: false }],
    ["consent missing", { locale: "en", email: "a@b.co" }],
    ["invalid address", { ...input, email: "not-an-address" }],
    ["address with a space", { ...input, email: "a b@c.co" }],
    ["long address", { ...input, email: `${"a".repeat(250)}@b.co` }],
    ["unsupported language", { ...input, locale: "ja" }],
    ["extra field", { ...input, extra: 1 }],
    ["not JSON", "{"],
  ])("rejects %s", async (_, body) => {
    const { submit, handle } = setup();
    const response = await handle(request(body));
    expect(response.status).toBe(400);
    expect(submit).not.toHaveBeenCalled();
  });
  it("rejects another origin and a body over the limit", async () => {
    const { submit, handle } = setup();
    expect((await handle(request(input, { origin: "https://example.com" }))).status).toBe(400);
    expect((await handle(request({ ...input, email: `${"a".repeat(3000)}@b.co` }))).status).toBe(400);
    expect(submit).not.toHaveBeenCalled();
  });
  it("stops reading a body that runs past the limit and refuses a declared length over it before reading", async () => {
    const { submit, handle } = setup();
    let pulls = 0;
    const endless = new ReadableStream<Uint8Array>({ pull(controller) { pulls += 1; controller.enqueue(new TextEncoder().encode(" ".repeat(512))); } });
    const streamed = new Request("https://kyaa.io/api/kpex/ticket-alert", {
      method: "POST", headers: { origin: "https://kyaa.io", "content-type": "application/json" }, body: endless, duplex: "half",
    } as RequestInit);
    expect((await handle(streamed)).status).toBe(400);
    expect(pulls).toBeLessThan(20);
    expect((await handle(request(input, { "content-length": "999999" }))).status).toBe(400);
    expect(submit).not.toHaveBeenCalled();
  });
  it("answers 404 while the page is hidden and 429 when rate limited", async () => {
    for (const [code, status] of [["KPEX_NOT_OPEN", 404], ["KPEX_ALERT_RATE_LIMITED", 429]] as const) {
      const submit = vi.fn().mockRejectedValue(new KpexAlertError(code));
      const response = await createKpexAlertHandler({ repository: { submit }, secret: "test-secret-value", vercel: true })(request());
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: { code } });
    }
  });
});

describe("KPEX ticket alert repository", () => {
  const rpc = (error: { message?: string; code?: string } | null, data: unknown = true) => createKpexAlertRepository({ rpc: () => Promise.resolve({ data, error }) });
  it("maps database errors to codes", async () => {
    await expect(rpc({ message: "KPEX_NOT_OPEN" }).submit({})).rejects.toMatchObject({ code: "KPEX_NOT_OPEN" });
    await expect(rpc({ message: "KPEX_ALERT_RATE_LIMITED" }).submit({})).rejects.toMatchObject({ code: "KPEX_ALERT_RATE_LIMITED" });
    await expect(rpc({ message: "KPEX_ALERT_INVALID" }).submit({})).rejects.toMatchObject({ code: "KPEX_ALERT_INVALID" });
    await expect(rpc({ code: "PGRST202" }).submit({})).rejects.toMatchObject({ code: "KPEX_NOT_OPEN" });
    await expect(rpc({ message: "boom", code: "XX000" }).submit({})).rejects.toMatchObject({ code: "KPEX_ALERT_UNAVAILABLE" });
    await expect(rpc(null, false).submit({})).rejects.toMatchObject({ code: "KPEX_ALERT_UNAVAILABLE" });
    await expect(rpc(null).submit({})).resolves.toBeUndefined();
  });
});
