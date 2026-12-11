/**
 * 미션북 공지는 /guide/dukjil에서 열리고 공유·댓글은 같은 공지에 기록한다.
 * 좋아요는 안내 글이 아니라 X 오픈 이벤트의 좋아요 하나다(followEventSlug 크리에이터 좋아요, 1인 1회). 싫어요는 없다.
 */
export const MISSIONBOOK_NOTICE_SLUG = "dukjil-missionbook";

/**
 * 사용자 2026-11-16 14:1x "UI에 보여줄 때는 0이 아니라 10부터 시작": 미션북 좋아요 수는 화면에서만 이벤트 참여 수 + 10으로 보인다.
 * 집계·명단·어드민은 실제 수(이벤트 좋아요)를 그대로 쓴다. DESIGN.md 7절 RollingNumber '실제 값만'의 예외로 기록했다.
 */
export const MISSIONBOOK_LIKE_DISPLAY_START = 10;

/** The like count the mission book shows: the real event likes plus the display start. */
export function displayedMissionbookLikes(realCount: number): number {
  return realCount + MISSIONBOOK_LIKE_DISPLAY_START;
}
