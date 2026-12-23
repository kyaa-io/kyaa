import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { drainPopupStampTelegram, processPopupStampTelegram } from "./telegram";

const rpc = vi.fn();
const env = { TELEGRAM_KYAA_ALERT_BOT_TOKEN: "123:abc_DEF", POPUP_STAMP_TELEGRAM_CHAT_ID: "-1001234" };
const claim = { id: "11111111-1111-4111-8111-111111111111", claimToken: "22222222-2222-4222-8222-222222222222" };
const line = { body: "[FLENO 팝업] 스탬프 1/5 · FLENO · 팬*** · 오늘 누적 출석 1" };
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
    expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({ chat_id: "-1001234", text: line.body });
    expect(rpc).toHaveBeenLastCalledWith("finish_popup_stamp_telegram_delivery", { p_delivery_id: claim.id, p_claim_token: claim.claimToken, p_outcome: "sent", p_message_id: 77, p_retry_after: null });
  });

  it("keeps a throttled line for its retry time", async () => {
    rpc.mockResolvedValueOnce(claim).mockResolvedValueOnce(line).mockResolvedValueOnce(null);
    await processPopupStampTelegram(rpc, env, reply(429, { ok: false, error_code: 429, parameters: { retry_after: 9 } }));
    expect(rpc).toHaveBeenLastCalledWith("finish_popup_stamp_telegram_delivery", expect.objectContaining({ p_outcome: "throttled", p_retry_after: 9, p_message_id: null }));
  });

  it("stops when the queue is empty and sends at most four lines after one check-in", async () => {
    rpc.mockResolvedValueOnce(null);
    await drainPopupStampTelegram(rpc, env, reply(200, {}));
    expect(rpc).toHaveBeenCalledTimes(1);
    rpc.mockReset();
    rpc.mockImplementation(async (name: string) => name === "claim_popup_stamp_telegram_delivery" ? claim : name === "begin_popup_stamp_telegram_delivery" ? line : null);
    await drainPopupStampTelegram(rpc, env, reply(200, { ok: true, result: { message_id: 1 } }));
    expect(rpc.mock.calls.filter(([name]) => name === "claim_popup_stamp_telegram_delivery")).toHaveLength(4);
  });
});
