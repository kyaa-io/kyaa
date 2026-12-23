import "server-only";
import { z } from "zod";
import type { FanpageDependencies } from "@/server/fanpage/routes";
import { sendRunmusicTelegram } from "@/server/runmusic/telegram";
import { telegramNoticeFetch } from "@/server/telegram/telegram-notice-fetch";

const claimSchema = z.object({ id: z.uuid(), claimToken: z.uuid() }).strict();
const lineSchema = z.object({ body: z.string().min(1).max(400) }).strict();
const configSchema = z.object({ token: z.string().regex(/^\d+:[A-Za-z0-9_-]+$/), chatId: z.string().regex(/^-\d+$/) });

/**
 * Sends the queued operator lines of the pop-up stamp tours (one per stamp, one per lucky-draw entry) through the Kyaa alert bot.
 * The room is POPUP_STAMP_TELEGRAM_CHAT_ID; without it nothing is sent and the lines wait. The check-in already committed.
 */
export async function processPopupStampTelegram(
  rpc: FanpageDependencies["rpc"], env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = telegramNoticeFetch,
): Promise<"disabled" | "idle" | "handled"> {
  const config = configSchema.safeParse({ token: env.TELEGRAM_KYAA_ALERT_BOT_TOKEN, chatId: env.POPUP_STAMP_TELEGRAM_CHAT_ID });
  if (!config.success) return "disabled";
  const raw = await rpc("claim_popup_stamp_telegram_delivery", {});
  if (raw === null) return "idle";
  const claim = claimSchema.parse(raw);
  const args = { p_delivery_id: claim.id, p_claim_token: claim.claimToken };
  const line = await rpc("begin_popup_stamp_telegram_delivery", { ...args, p_chat_id: config.data.chatId });
  if (line === null) return "handled";
  const result = await sendRunmusicTelegram(config.data, lineSchema.parse(line).body, fetcher);
  // A failed finish leaves the line fenced; its lease expiry makes it unknown, never a second send.
  await rpc("finish_popup_stamp_telegram_delivery", {
    ...args, p_outcome: result.outcome,
    p_message_id: result.outcome === "sent" ? result.messageId : null,
    p_retry_after: result.outcome === "throttled" ? result.retryAfter : null,
  });
  return "handled";
}

/** After a check-in: sends what is due (this stamp's lines and any earlier line whose retry time came), at most four. */
export async function drainPopupStampTelegram(rpc: FanpageDependencies["rpc"], env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = telegramNoticeFetch) {
  for (let handled = 0; handled < 4; handled++) {
    if (await processPopupStampTelegram(rpc, env, fetcher) !== "handled") return;
  }
}
