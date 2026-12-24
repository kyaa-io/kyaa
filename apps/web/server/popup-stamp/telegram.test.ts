import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { drainPopupStampTelegram, processPopupStampTelegram, renderPopupStampAlert } from "./telegram";

const rpc = vi.fn();
const env = { TELEGRAM_KYAA_ALERT_BOT_TOKEN: "123:abc_DEF", POPUP_STAMP_TELEGRAM_CHAT_ID: "-1001234" };
const claim = { id: "11111111-1111-4111-8111-111111111111", claimToken: "22222222-2222-4222-8222-222222222222" };
const line = { body: "[FLENO 팝업] 스탬프 1/5 · FLENO · 팬클럽지니 · 오늘 누적 출석 1" };
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("pop-up stamp operator alerts", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("sends nothing and leaves the queue alone without the room setting", async () => {
    const fetcher = reply(200, {});
    expect(await processPopupStampTelegram(rpc, { TELEGRAM_KYAA_ALERT_BOT_TOKEN: env.TELEGRAM_KYAA_ALERT_BOT_TOKEN }, fetcher)).toBe("disabled");
    expect(rpc).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("claims one line, sends it to the configured room and records the message", async () => {
    rpc.mockResolvedValueOnce(claim).mockResolvedValueOnce(line).mockResolvedValueOnce(null);
    const fetcher = reply(200, { ok: true, result: { message_id: 77 } });
    expect(await processPopupStampTelegram(rpc, env, fetcher)).toBe("handled");
    expect(rpc).toHaveBeenNthCalledWith(2, "begin_popup_stamp_telegram_delivery", { p_delivery_id: claim.id, p_claim_token: claim.claimToken, p_chat_id: "-1001234" });
    expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({
      chat_id: "-1001234", parse_mode: "HTML", text: renderPopupStampAlert(line.body),
    });
    expect(rpc).toHaveBeenLastCalledWith("finish_popup_stamp_telegram_delivery", { p_delivery_id: claim.id, p_claim_token: claim.claimToken, p_outcome: "sent", p_message_id: 77, p_retry_after: null });
  });

  it("falls back to the KYAA-ALERT room when the pop-up room is not set, and prefers the pop-up room when it is", async () => {
    const alertEnv = { TELEGRAM_KYAA_ALERT_BOT_TOKEN: env.TELEGRAM_KYAA_ALERT_BOT_TOKEN, TELEGRAM_KYAA_ALERT_CHAT_ID: "-1009999" };
    for (const [setting, room] of [[alertEnv, "-1009999"], [{ ...alertEnv, POPUP_STAMP_TELEGRAM_CHAT_ID: "" }, "-1009999"], [{ ...alertEnv, POPUP_STAMP_TELEGRAM_CHAT_ID: "-1001234" }, "-1001234"]] as const) {
      rpc.mockReset();
      rpc.mockResolvedValueOnce(claim).mockResolvedValueOnce(line).mockResolvedValueOnce(null);
      const fetcher = reply(200, { ok: true, result: { message_id: 5 } });
      expect(await processPopupStampTelegram(rpc, setting, fetcher)).toBe("handled");
      expect(rpc).toHaveBeenNthCalledWith(2, "begin_popup_stamp_telegram_delivery", expect.objectContaining({ p_chat_id: room }));
      expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)).chat_id).toBe(room);
    }
  });

  it("renders the stamp and lucky-draw lines as HTML alerts with the whole nickname", () => {
    expect(renderPopupStampAlert("[FLENO 팝업] 스탬프 3/5 · Brand A · 화이트스노우 · 오늘 누적 출석 12"))
      .toBe("🎄 <b>FLENO 홀리데이 팝업</b> · 스탬프 3/5\n●●●○○  <b>Brand A</b>\n👤 화이트스노우 · 오늘 누적 출석 <b>12</b>");
    expect(renderPopupStampAlert("[FLENO 팝업] 스탬프 2/5 · TOSE · fan.one+test@example.com (화이트스노우) · 오늘 누적 출석 60"))
      .toBe("🎄 <b>FLENO 홀리데이 팝업</b> · 스탬프 2/5\n●●○○○  <b>TOSE</b>\n👤 fan.one+test@example.com (화이트스노우) · 오늘 누적 출석 <b>60</b>");
    expect(renderPopupStampAlert("[FLENO 팝업] 스탬프 1/5 · FLENO · a&b@example.com (a·b <i>) · 오늘 누적 출석 3"))
      .toBe("🎄 <b>FLENO 홀리데이 팝업</b> · 스탬프 1/5\n●○○○○  <b>FLENO</b>\n👤 a&amp;b@example.com (a·b &lt;i&gt;) · 오늘 누적 출석 <b>3</b>");
    expect(renderPopupStampAlert("[FLENO 팝업] 럭키드로우 응모 완료 · 누적 응모 7"))
      .toBe("🎄 <b>FLENO 홀리데이 팝업</b>\n🎁 <b>럭키드로우 응모 완료!</b> · 누적 응모 <b>7</b>");
  });

  it("escapes HTML in brand names and in lines of an unknown shape", () => {
    expect(renderPopupStampAlert("[FLENO 팝업] 스탬프 1/5 · A & <b>B</b> · 팬클럽지니 · 오늘 누적 출석 1")).toContain("<b>A &amp; &lt;b&gt;B&lt;/b&gt;</b>");
    expect(renderPopupStampAlert("<i>새 형식</i> & 1")).toBe("🎄 <b>FLENO 홀리데이 팝업</b>\n&lt;i&gt;새 형식&lt;/i&gt; &amp; 1");
  });

  it("keeps a throttled line for its retry time", async () => {
    rpc.mockResolvedValueOnce(claim).mockResolvedValueOnce(line).mockResolvedValueOnce(null);
    await processPopupStampTelegram(rpc, env, reply(429, { ok: false, error_code: 429, parameters: { retry_after: 9 } }));
    expect(rpc).toHaveBeenLastCalledWith("finish_popup_stamp_telegram_delivery", expect.objectContaining({ p_outcome: "throttled", p_retry_after: 9, p_message_id: null }));
  });

  it("stops when the queue is empty and sends at most ten lines after one check-in", async () => {
    rpc.mockResolvedValueOnce(null);
    await drainPopupStampTelegram(rpc, env, reply(200, {}));
    expect(rpc).toHaveBeenCalledTimes(1);
    rpc.mockReset();
    rpc.mockImplementation(async (name: string) => name === "claim_popup_stamp_telegram_delivery" ? claim : name === "begin_popup_stamp_telegram_delivery" ? line : null);
    await drainPopupStampTelegram(rpc, env, reply(200, { ok: true, result: { message_id: 1 } }));
    expect(rpc.mock.calls.filter(([name]) => name === "claim_popup_stamp_telegram_delivery")).toHaveLength(10);
  });

  it("works through a backlog of waiting lines until the queue is empty", async () => {
    let waiting = 7;
    rpc.mockImplementation(async (name: string) => name === "claim_popup_stamp_telegram_delivery" ? (waiting-- > 0 ? claim : null) : name === "begin_popup_stamp_telegram_delivery" ? line : null);
    const fetcher = reply(200, { ok: true, result: { message_id: 1 } });
    await drainPopupStampTelegram(rpc, env, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(7);
  });

  it("stops at the first throttled line and does not claim more", async () => {
    rpc.mockImplementation(async (name: string) => name === "claim_popup_stamp_telegram_delivery" ? claim : name === "begin_popup_stamp_telegram_delivery" ? line : null);
    const fetcher = reply(429, { ok: false, error_code: 429, parameters: { retry_after: 9 } });
    await drainPopupStampTelegram(rpc, env, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.filter(([name]) => name === "claim_popup_stamp_telegram_delivery")).toHaveLength(1);
  });

  it("stops when the room rejects a line", async () => {
    rpc.mockImplementation(async (name: string) => name === "claim_popup_stamp_telegram_delivery" ? claim : name === "begin_popup_stamp_telegram_delivery" ? line : null);
    const fetcher = reply(403, { ok: false, error_code: 403 });
    await drainPopupStampTelegram(rpc, env, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
