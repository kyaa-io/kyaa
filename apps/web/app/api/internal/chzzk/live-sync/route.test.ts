import { afterEach, describe, expect, it, vi } from "vitest";

const scan = vi.hoisted(() => ({ write: vi.fn(), telegram: vi.fn<typeof fetch>() }));

vi.mock("server-only", () => ({}));
vi.mock("@/server/cron/owner", () => ({ cronOwnerResponse: () => null }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({}) }));
vi.mock("../../../../../server/config/env", () => ({ loadServerEnv: () => ({
  SUPABASE_URL: "http://127.0.0.1", SUPABASE_SERVICE_ROLE_KEY: "key", CHZZK_CLIENT_ID: "id", CHZZK_CLIENT_SECRET: "secret",
  TELEGRAM_KYAA_ALERT_BOT_TOKEN: "123456789:token", TELEGRAM_KYAA_ALERT_CHAT_ID: "-1000000",
}) }));
vi.mock("../../../../../server/content/published-content-repository", () => ({
  createPublishedContentRepositoryFromEnvironment: () => ({ list: async () => [] }),
}));
vi.mock("../../../../../server/chzzk/live-repository", () => ({ createChzzkLiveRepository: () => ({ write: scan.write }) }));
// A scan that took 31 s: the clock moves while the (empty) observation runs.
vi.mock("../../../../../server/chzzk/live-source", () => ({
  fetchChzzkLiveObservations: async () => { vi.advanceTimersByTime(31_000); return { complete: true, pages: 400, observations: [] }; },
}));
vi.mock("../../../../../server/telegram/telegram-notice-fetch", () => ({ telegramNoticeFetch: scan.telegram }));

const secret = "s".repeat(32);
const call = async () => {
  vi.resetModules();
  const { GET } = await import("./route");
  return GET(new Request("http://localhost/api/internal/chzzk/live-sync", { headers: { authorization: `Bearer ${secret}` } }));
};

describe("CHZZK live sync route", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); scan.write.mockReset(); scan.telegram.mockReset(); });

  it.each([
    { name: "stored", write: () => Promise.resolve(), status: 200, stored: true },
    { name: "not stored", write: () => Promise.reject(new Error("db down")), status: 503, stored: false },
  ])("logs and warns about a slow scan when the result is $name", async ({ write, status, stored }) => {
    vi.useFakeTimers();
    vi.stubEnv("CRON_SECRET", secret);
    vi.stubEnv("CHZZK_LIVE_ENABLED", "true");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    scan.write.mockImplementation(write);
    scan.telegram.mockResolvedValue(new Response("{}"));

    const response = await call();

    expect(response.status).toBe(status);
    expect(JSON.parse(String(info.mock.calls[0]?.[0]))).toMatchObject({ event: "chzzk_live_scan", durationMs: 31_000, pages: 400, stored });
    expect(scan.telegram).toHaveBeenCalledTimes(1);
    const text = String(JSON.parse(String(scan.telegram.mock.calls[0]?.[1]?.body)).text);
    expect(text).toContain("소요 31초 · 400쪽");
    expect(text.includes("저장하지 못했습니다")).toBe(!stored);
  });
});
