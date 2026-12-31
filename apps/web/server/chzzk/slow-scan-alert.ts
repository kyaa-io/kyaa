import "server-only";
import { telegramNoticeFetch } from "../telegram/telegram-notice-fetch";

/** The scan gives up at 45 s (live-source.ts) and then cannot mark ended broadcasts offline; warn before that. */
export const SLOW_SCAN_MS = 30_000;
const REPEAT_MS = 3_600_000;

/** The room is Korean-only operator copy; it is never shown on a member screen. */
const alertKo = {
  title: "⚠️ 치지직 라이브 확인이 느립니다",
  took: (seconds: number, pages: number, complete: boolean) => `소요 ${seconds}초 · ${pages}쪽 · ${complete ? "끝까지 읽음" : "중단됨"}`,
  risk: "45초를 넘으면 끝난 방송을 '방송 끝'으로 기록하지 못합니다.",
  unsaved: "이번 확인 결과는 저장하지 못했습니다.",
};

type Scan = Readonly<{ durationMs: number; pages: number; complete: boolean; stored: boolean }>;
type Room = Readonly<{ botToken?: string; chatId?: string }>;

/**
 * Sends one operator warning to the KYAA-ALERT room, at most hourly per web task: the scan runs every minute and
 * stays slow for hours once CHZZK has that many channels on air. Never throws; a failed send does not fail the sync.
 */
export function createSlowScanAlert(deps: { fetcher?: typeof fetch; now?: () => number } = {}) {
  let lastAlert = -Infinity;
  return async (scan: Scan, room: Room): Promise<void> => {
    const now = (deps.now ?? Date.now)();
    if (scan.durationMs <= SLOW_SCAN_MS || !room.botToken || !room.chatId || now - lastAlert < REPEAT_MS) return;
    lastAlert = now;
    const text = [
      alertKo.title,
      alertKo.took(Math.round(scan.durationMs / 1000), scan.pages, scan.complete),
      alertKo.risk,
      ...(scan.stored ? [] : [alertKo.unsaved]),
    ].join("\n");
    try {
      const response = await (deps.fetcher ?? telegramNoticeFetch)(`https://api.telegram.org/bot${room.botToken}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: room.chatId, text }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) console.error("CHZZK_SLOW_SCAN_ALERT_FAILED", { status: response.status });
    } catch {
      console.error("CHZZK_SLOW_SCAN_ALERT_FAILED", { status: null });
    }
  };
}
