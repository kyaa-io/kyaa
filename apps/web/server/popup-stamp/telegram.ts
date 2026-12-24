import "server-only";
import { z } from "zod";
import type { FanpageDependencies } from "@/server/fanpage/routes";
import { sendRunmusicTelegram } from "@/server/runmusic/telegram";
import { telegramNoticeFetch } from "@/server/telegram/telegram-notice-fetch";

const claimSchema = z.object({ id: z.uuid(), claimToken: z.uuid() }).strict();
const lineSchema = z.object({ body: z.string().min(1).max(400) }).strict();
const POPUP_STAMP_DRAIN_LIMIT = 10;
const HEADER = "🎄 <b>FLENO 홀리데이 팝업</b>";
const stampLine = /^\[FLENO 팝업\] 스탬프 (\d+)\/(\d+) · ([^·]+?) · (.+) · 오늘 누적 출석 (\d+)$/;
const entryLine = /^\[FLENO 팝업\] 럭키드로우 응모 완료 · 누적 응모 (\d+)$/;
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const chatIdOf = (env: Record<string, string | undefined>) => env.POPUP_STAMP_TELEGRAM_CHAT_ID?.trim() || env.TELEGRAM_KYAA_ALERT_CHAT_ID?.trim();
const configSchema = z.object({ token: z.string().regex(/^\d+:[A-Za-z0-9_-]+$/), chatId: z.string().regex(/^-\d+$/) });

/**
 * Turns a queued plain line into the alert shown in the room (HTML parse mode, every stored value escaped).
 * A line in a shape this does not know is sent as its own escaped text, never dropped.
 */
export function renderPopupStampAlert(body: string): string {
  const stamp = stampLine.exec(body);
  if (stamp) {
    const done = Math.min(Number(stamp[1]), 20);
    const total = Math.min(Math.max(Number(stamp[2]), done), 20);
    const dots = "●".repeat(done) + "○".repeat(total - done);
    return `${HEADER} · 스탬프 ${stamp[1]}/${stamp[2]}\n${dots}  <b>${escapeHtml(stamp[3])}</b>\n👤 ${escapeHtml(stamp[4])} · 오늘 누적 출석 <b>${stamp[5]}</b>`;
  }
  const entry = entryLine.exec(body);
  if (entry) return `${HEADER}\n🎁 <b>럭키드로우 응모 완료!</b> · 누적 응모 <b>${entry[1]}</b>`;
  return `${HEADER}\n${escapeHtml(body)}`;
}

/**
 * Sends the queued operator lines of the pop-up stamp tours (one per stamp, one per lucky-draw entry) through the Kyaa alert bot.
 * The room is POPUP_STAMP_TELEGRAM_CHAT_ID, else the KYAA-ALERT room (TELEGRAM_KYAA_ALERT_CHAT_ID) the bot already sits in;
 * with neither nothing is sent and the lines wait. The check-in already committed.
 */
export async function processPopupStampTelegram(
  rpc: FanpageDependencies["rpc"], env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = telegramNoticeFetch,
): Promise<"disabled" | "idle" | "handled" | "stopped"> {
  const config = configSchema.safeParse({ token: env.TELEGRAM_KYAA_ALERT_BOT_TOKEN, chatId: chatIdOf(env) });
  if (!config.success) return "disabled";
  const raw = await rpc("claim_popup_stamp_telegram_delivery", {});
  if (raw === null) return "idle";
  const claim = claimSchema.parse(raw);
  const args = { p_delivery_id: claim.id, p_claim_token: claim.claimToken };
  const line = await rpc("begin_popup_stamp_telegram_delivery", { ...args, p_chat_id: config.data.chatId });
  if (line === null) return "handled";
  const result = await sendRunmusicTelegram(config.data, renderPopupStampAlert(lineSchema.parse(line).body), fetcher, "HTML");
  // A failed finish leaves the line fenced; its lease expiry makes it unknown, never a second send.
  await rpc("finish_popup_stamp_telegram_delivery", {
    ...args, p_outcome: result.outcome,
    p_message_id: result.outcome === "sent" ? result.messageId : null,
    p_retry_after: result.outcome === "throttled" ? result.retryAfter : null,
  });
  // A throttled, rejected or unknown answer means the room is not taking messages now: the caller stops instead of claiming more.
  return result.outcome === "sent" ? "handled" : "stopped";
}

/** After a check-in: sends what is due (this stamp's lines and the earlier backlog, oldest first), at most ten, and stops at the first line that is not sent. */
export async function drainPopupStampTelegram(rpc: FanpageDependencies["rpc"], env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = telegramNoticeFetch) {
  for (let handled = 0; handled < POPUP_STAMP_DRAIN_LIMIT; handled++) {
    if (await processPopupStampTelegram(rpc, env, fetcher) !== "handled") return;
  }
}
