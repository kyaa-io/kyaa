import "server-only";
import { z } from "zod";
import { PAST_EVENTS, type PastEventKey, type PastEventMetricKind, type PastEventsResponse } from "@/features/past-events/domain";
import { createPublicHomeNoticeRepository } from "@/server/home-notice/home-notice-dependencies";
import { archiveDatabase, readPastDrawArchive } from "@/server/raffle/past-draw-archive";

const count = z.number().int().nonnegative();
const statsSchema = z.object({
  banksyCampaignIds: z.array(z.uuid()),
  counts: z.object({ elinaBanksy: count, runmusic: count, waveFanpage: count, xOpen: count, fanpageLikes: count }),
});

/**
 * 행사별 이동 주소와 참여 수 이름. 공지는 환경마다 주소 이름이 달라 공개된 첫 공지를 쓰고,
 * 없으면 그 행사의 공개 화면으로 보낸다.
 */
const SOURCES: Record<PastEventKey, { notices: string[]; fallback: string; stat: { name: keyof z.infer<typeof statsSchema>["counts"]; kind: PastEventMetricKind } | null }> = {
  "fanpage-likes": { notices: [], fallback: "/pages/groups", stat: { name: "fanpageLikes", kind: "participants" } },
  "x-open": { notices: [], fallback: "/x-opening-1116", stat: { name: "xOpen", kind: "likes" } },
  runmusic: { notices: ["event-runmusic-winners", "runmusic-winner-notice"], fallback: "/connect/runmusic", stat: { name: "runmusic", kind: "entrants" } },
  "kyaa-wave": { notices: ["kyaa-wave-bloomingbit-1029", "event-kyaa-wave-rsvp-closed"], fallback: "/kyaa-wave-fanpage", stat: null },
  "kyaa-wave-fanpage": { notices: ["event-kyaa-wave-fanpage"], fallback: "/kyaa-wave-fanpage", stat: { name: "waveFanpage", kind: "participants" } },
  "elina-banksy": { notices: ["event-elina-banksy"], fallback: "/pages/elina-fan-guide", stat: { name: "elinaBanksy", kind: "entrants" } },
};

export async function readPastEvents(locale: "ko" | "en", now: Date): Promise<PastEventsResponse> {
  const notices = createPublicHomeNoticeRepository();
  const [stats, archive, targets] = await Promise.all([
    archiveDatabase().rpc("read_public_past_event_stats"),
    readPastDrawArchive(locale, now),
    Promise.all(PAST_EVENTS.map(async event => {
      const source = SOURCES[event.key];
      const found = await Promise.all(source.notices.map(slug => notices.findPublished(locale, slug)));
      const notice = found.find(item => item !== null);
      return { key: event.key, source, href: notice ? `/notices/${notice.slug}` : source.fallback, noticeSlugs: source.notices };
    })),
  ]);
  if (stats.error) throw stats.error;
  const { counts, banksyCampaignIds } = statsSchema.parse(stats.data);

  // 목록의 행사가 이미 보여 주는 회차는 `others`에서 뺀다: 뱅크시 회차, 런앤뮤직 등록 회차, 같은 공지를 결과로 건 회차.
  const coveredKeys = new Set(banksyCampaignIds.map(id => `campaign-${id}`));
  const coveredPaths = new Set(targets.flatMap(target => target.noticeSlugs.map(slug => `/notices/${slug}`)));
  return {
    events: targets.map(({ key, source, href }) => {
      const value = source.stat ? counts[source.stat.name] : 0;
      return { key, href, count: source.stat && value > 0 ? { kind: source.stat.kind, value } : null };
    }),
    others: archive
      .filter(item => !coveredKeys.has(item.key) && item.sourceKind !== "runmusic" && !(item.resultPath && coveredPaths.has(item.resultPath)))
      .map(({ key, title, closesAt, image, resultPath }) => ({ key, title, closesAt, image, resultPath })),
  };
}
