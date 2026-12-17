import "server-only";
import { z } from "zod";
import { telegramNoticeFetch } from "../telegram/telegram-notice-fetch";

type RpcClient = { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> };

const alertsSchema = z.array(z.object({
  id: z.string().uuid(),
  round: z.number().int(),
  name: z.string().min(1).max(80),
  affiliation: z.string().min(1).max(120),
  sponsorIntent: z.boolean(),
  createdAt: z.string(),
}));
const telegramResponseSchema = z.object({ ok: z.boolean() });

const kstFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
function kstTime(iso: string) {
  const parts = Object.fromEntries(kstFormat.formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  return `${parts.month}/${parts.day} ${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
}

/** The room is Korean-only operator copy; it is never shown on a member screen. */
const alertKo = {
  title: "kyaa wave 봉사 신청",
  sponsorTitle: "💛 후원 의사 있음 · kyaa wave 봉사 신청",
  affiliation: "소속",
  sponsor: "후원 의사",
  yes: "예",
  no: "아니오",
  applied: "신청",
  roundName: (round: number, name: string) => `${round}회 · ${name}`,
};

/** Plain text on purpose: no parse mode, so a name cannot add markup. Phone and email are never part of the claim. */
export function volunteerAlertText(alert: z.infer<typeof alertsSchema>[number], adminUrl: string) {
  return [
    alert.sponsorIntent ? alertKo.sponsorTitle : alertKo.title,
    alertKo.roundName(alert.round, alert.name),
    `${alertKo.affiliation}: ${alert.affiliation}`,
    `${alertKo.sponsor}: ${alert.sponsorIntent ? alertKo.yes : alertKo.no}`,
    `${alertKo.applied}: ${kstTime(alert.createdAt)} (KST)`,
    adminUrl,
  ].join("\n");
}

/**
 * Sends the unsent applications to the Telegram room. Never throws: a failed send leaves the row unsent,
 * and the claim lets the next submit take it again (up to 5 tries). A lost Telegram answer can therefore
 * repeat one alert; a missed application is the worse outcome for an event this size.
 */
export function createVolunteerAlertNotifier(deps: { client: RpcClient; botToken: string; chatId: string; appOrigin: string; fetcher?: typeof fetch }) {
  const fetcher = deps.fetcher ?? telegramNoticeFetch;
  const adminUrl = `${new URL(deps.appOrigin).origin}/admin/byus-day-rsvps`;
  return async function notifyVolunteerApplications(): Promise<number> {
    let sent = 0;
    try {
      const claim = await deps.client.rpc("claim_wave_volunteer_telegram_alerts", { p_limit: 5 });
      if (claim.error) {
        console.error("WAVE_VOLUNTEER_ALERT_CLAIM_FAILED", { code: claim.error.code });
        return 0;
      }
      const alerts = alertsSchema.parse(claim.data);
      for (const alert of alerts) {
        const response = await fetcher(`https://api.telegram.org/bot${deps.botToken}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: deps.chatId, text: volunteerAlertText(alert, adminUrl), disable_web_page_preview: true }),
          signal: AbortSignal.timeout(8_000),
        });
        const payload = telegramResponseSchema.safeParse(await response.json().catch(() => null));
        if (!response.ok || !payload.success || !payload.data.ok) {
          console.error("WAVE_VOLUNTEER_ALERT_SEND_FAILED", { status: response.status });
          break;
        }
        sent += 1;
        const finish = await deps.client.rpc("finish_wave_volunteer_telegram_alert", { p_id: alert.id });
        if (finish.error) console.error("WAVE_VOLUNTEER_ALERT_FINISH_FAILED", { code: finish.error.code });
      }
    } catch (error) {
      console.error("WAVE_VOLUNTEER_ALERT_FAILED", { name: error instanceof Error ? error.name : "unknown" });
    }
    return sent;
  };
}
