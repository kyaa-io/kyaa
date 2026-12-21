import "server-only";
import { z } from "zod";
import { shortLink } from "@/features/analytics/domain/short-links";
import { WAVE_ROUND_TWO_NOTICE, waveLikeOpen } from "@/features/wave-volunteer/meetings";
import { telegramNoticeFetch } from "../telegram/telegram-notice-fetch";

type RpcClient = { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> };

const digestSchema = z.object({
  hourStart: z.string(),
  hourEnd: z.string(),
  likes: z.number().int().nonnegative(),
  newMembers: z.number().int().nonnegative(),
  visits: z.number().int().nonnegative(),
  totalLikes: z.number().int().nonnegative(),
}).nullable();
const telegramResponseSchema = z.object({ ok: z.boolean() });
type Digest = NonNullable<z.infer<typeof digestSchema>>;

const HOUR = 3_600_000;
const WAVE2_VISIT = shortLink("wave2")!.visit;

const kstDay = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit" });
const kstHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function kstRange(startIso: string, endIso: string) {
  const start = new Date(startIso), end = new Date(endIso);
  const day = Object.fromEntries(kstDay.formatToParts(start).map(part => [part.type, part.value]));
  return `${day.month}/${day.day} ${kstHour.format(start)}–${kstHour.format(end).replace("00:00", "24:00")}`;
}

/** Operator copy for the KYAA-ALERT room, Korean only, never shown on a member screen. */
const digestKo = {
  title: (range: string) => `kyaa wave 2회 좋아요 · ${range} (KST)`,
  likes: (likes: number, newMembers: number) => `새 좋아요 ${likes}명 (그중 이번 시간 신규 가입 ${newMembers}명)`,
  visits: (visits: number) => `짧은 주소 kyaa.io/go/wave2 방문 ${visits}회`,
  total: (total: number) => `누적 좋아요 ${total}명`,
};

/** Counts only: no names, emails or account ids. Plain text, no parse mode. */
export function likeDigestText(digest: Digest, pageUrl: string) {
  return [
    digestKo.title(kstRange(digest.hourStart, digest.hourEnd)),
    digestKo.likes(digest.likes, digest.newMembers),
    digestKo.visits(digest.visits),
    digestKo.total(digest.totalLikes),
    pageUrl,
  ].join("\n");
}

/**
 * Sends the summary of the last full hour to the KYAA-ALERT room. Called by a cron tick (the IndexNow schedule, every 5 minutes);
 * the database claim keeps one send per hour, skips hours with no like and no visit, and lets a failed send be tried again on a later tick.
 * Stops on its own after the hour that ends the like event (1/25 24:00 KST). Never throws: the tick it rides on must not fail because of it.
 */
export function createWaveLikeDigestNotifier(deps: { client: RpcClient; botToken: string; chatId: string; appOrigin: string; fetcher?: typeof fetch; now?: () => number }) {
  const fetcher = deps.fetcher ?? telegramNoticeFetch;
  const pageUrl = `${new URL(deps.appOrigin).origin}/kyaa-wave-fanpage?round=2`;
  return async function notifyWaveLikeDigest(): Promise<"sent" | "none" | "over" | "failed"> {
    const now = (deps.now ?? Date.now)();
    if (!waveLikeOpen(now - HOUR)) return "over";
    try {
      const claim = await deps.client.rpc("claim_wave_like_digest", { p_notice_slug: WAVE_ROUND_TWO_NOTICE, p_visit_campaign: WAVE2_VISIT, p_now: new Date(now).toISOString() });
      if (claim.error) {
        console.error("WAVE_LIKE_DIGEST_CLAIM_FAILED", { code: claim.error.code });
        return "failed";
      }
      const digest = digestSchema.parse(claim.data);
      if (!digest) return "none";
      const response = await fetcher(`https://api.telegram.org/bot${deps.botToken}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: deps.chatId, text: likeDigestText(digest, pageUrl), disable_web_page_preview: true }),
        signal: AbortSignal.timeout(8_000),
      });
      const payload = telegramResponseSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !payload.success || !payload.data.ok) {
        console.error("WAVE_LIKE_DIGEST_SEND_FAILED", { status: response.status });
        return "failed";
      }
      const finish = await deps.client.rpc("finish_wave_like_digest", { p_hour_start: digest.hourStart });
      if (finish.error) console.error("WAVE_LIKE_DIGEST_FINISH_FAILED", { code: finish.error.code });
      return "sent";
    } catch (error) {
      console.error("WAVE_LIKE_DIGEST_FAILED", { name: error instanceof Error ? error.name : "unknown" });
      return "failed";
    }
  };
}
