import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createVolunteerAlertNotifier, volunteerAlertText } from "./volunteer-alert";
import { createVolunteerHandler } from "./volunteer-route";

// Sample values only; no real applicant data.
const alert = (over: Record<string, unknown> = {}) => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", round: 2, name: "시험 이름", affiliation: "시험 소속", sponsorIntent: true, createdAt: "2026-12-17T04:45:30.000Z", ...over,
});
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function setup(options: { alerts?: unknown[]; claimError?: boolean; telegram?: () => Response } = {}) {
  const rpc = vi.fn(async (name: string) => {
    if (name === "claim_wave_volunteer_telegram_alerts") return options.claimError ? { data: null, error: { code: "42883" } } : { data: options.alerts ?? [alert()], error: null };
    return { data: true, error: null };
  });
  const fetcher = vi.fn(async () => (options.telegram ?? (() => reply(200, { ok: true })))());
  const notify = createVolunteerAlertNotifier({ client: { rpc }, botToken: "123456789:test-token", chatId: "-5500000000001", appOrigin: "https://dev.kyaa.io/ignored/path", fetcher: fetcher as unknown as typeof fetch });
  return { rpc, fetcher, notify };
}

describe("kyaa wave volunteer Telegram alert", () => {
  it("writes name, affiliation, sponsor answer, KST time and the admin link, and nothing else", () => {
    const text = volunteerAlertText(alert() as never, "https://kyaa.io/admin/byus-day-rsvps");
    expect(text).toBe([
      "💛 후원 의사 있음 · kyaa wave 봉사 신청",
      "2회 · 시험 이름",
      "소속: 시험 소속",
      "후원 의사: 예",
      "신청: 12/17 13:45 (KST)",
      "https://kyaa.io/admin/byus-day-rsvps",
    ].join("\n"));
  });

  it("marks the no-sponsor answer plainly and keeps the headline neutral", () => {
    const text = volunteerAlertText(alert({ sponsorIntent: false }) as never, "https://kyaa.io/admin/byus-day-rsvps");
    expect(text.split("\n")[0]).toBe("kyaa wave 봉사 신청");
    expect(text).toContain("후원 의사: 아니오");
    expect(text).not.toContain("💛");
  });

  it("shows midnight as 00:00 and keeps the date in Korea time", () => {
    expect(volunteerAlertText(alert({ createdAt: "2026-12-16T15:00:00.000Z" }) as never, "https://kyaa.io/x")).toContain("신청: 12/17 00:00 (KST)");
  });

  it("sends each claimed row to the configured room, then marks it sent", async () => {
    const { rpc, fetcher, notify } = setup({ alerts: [alert(), alert({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", sponsorIntent: false })] });
    expect(await notify()).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot123456789:test-token/sendMessage");
    const body = JSON.parse(init.body as string);
    expect(body.chat_id).toBe("-5500000000001");
    expect(body.text).toContain("https://dev.kyaa.io/admin/byus-day-rsvps");
    expect(body).not.toHaveProperty("parse_mode");
    expect(rpc.mock.calls.map(call => call[0])).toEqual(["claim_wave_volunteer_telegram_alerts", "finish_wave_volunteer_telegram_alert", "finish_wave_volunteer_telegram_alert"]);
    expect(rpc).toHaveBeenCalledWith("finish_wave_volunteer_telegram_alert", { p_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
  });

  it("sends nothing when no row is waiting", async () => {
    const { fetcher, notify } = setup({ alerts: [] });
    expect(await notify()).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("leaves the row unsent and stops when Telegram refuses", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rpc, fetcher, notify } = setup({ alerts: [alert(), alert({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" })], telegram: () => reply(429, { ok: false }) });
    expect(await notify()).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(rpc).not.toHaveBeenCalledWith("finish_wave_volunteer_telegram_alert", expect.anything());
    expect(log).toHaveBeenCalledWith("WAVE_VOLUNTEER_ALERT_SEND_FAILED", { status: 429 });
    log.mockRestore();
  });

  it("does not throw when the network fails, and never logs the token or the applicant", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rpc, notify } = setup();
    const failing = createVolunteerAlertNotifier({ client: { rpc }, botToken: "123456789:test-token", chatId: "-5500000000001", appOrigin: "https://kyaa.io", fetcher: (async () => { throw new TypeError("connect ETIMEDOUT api.telegram.org bot123456789:test-token 시험 이름"); }) as unknown as typeof fetch });
    expect(await failing()).toBe(0);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/test-token|시험 이름/);
    log.mockRestore();
  });

  it("does not throw when the claim function is missing from the database", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetcher, notify } = setup({ claimError: true });
    expect(await notify()).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("rejects a malformed claim instead of sending it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetcher, notify } = setup({ alerts: [{ id: "not-a-uuid" }] });
    expect(await notify()).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("volunteer handler alert hook", () => {
  const input = { idempotencyKey: "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA", locale: "ko", name: "시험 이름", phone: "010-1234-5678", email: "TEST@example.com", affiliation: "시험 소속", sponsorIntent: true, sponsorAmount: 35000, consent: true };
  const request = (body: unknown) => new Request("https://kyaa.io/api/kyaa-wave/volunteer", { method: "POST", headers: { origin: "https://kyaa.io", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.1" }, body: JSON.stringify(body) });

  it("runs after an accepted application and not after a refused one", async () => {
    const afterAccepted = vi.fn();
    const handle = createVolunteerHandler({ repository: { submit: vi.fn().mockResolvedValue(undefined) }, secret: "test-secret-value", vercel: true, afterAccepted });
    expect((await handle(request({ ...input, consent: false }))).status).toBe(400);
    expect(afterAccepted).not.toHaveBeenCalled();
    expect((await handle(request(input))).status).toBe(202);
    expect(afterAccepted).toHaveBeenCalledTimes(1);
  });

  it("does not run when the database refuses the application", async () => {
    const afterAccepted = vi.fn();
    const { VolunteerError } = await import("./volunteer-route");
    const handle = createVolunteerHandler({ repository: { submit: vi.fn().mockRejectedValue(new VolunteerError("VOLUNTEER_RATE_LIMITED")) }, secret: "test-secret-value", vercel: true, afterAccepted });
    expect((await handle(request(input))).status).toBe(429);
    expect(afterAccepted).not.toHaveBeenCalled();
  });
});
