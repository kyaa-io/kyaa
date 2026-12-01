import { termsRevision } from "@/components/legal-content";

/**
 * 게임 추가 판의 이전 약관 기간. 실제 차감 값과 하루 상한은 DB `chemi_extra_play_limit(date)` 가 정한다.
 * 요금 안내 글은 같은 날(이용약관 개정 시행일, 한국 시간 0시)에 바뀐다(legal-pages.test.tsx 가 DB 날짜·값과 대조한다).
 */
export const PREVIOUS_EXTRA_PLAY = { mileage: 20, perDay: 3 } as const;

export function previousExtraPlayTermsApply(now: Date = new Date()) {
  return now.getTime() < Date.parse(`${termsRevision.effectiveDate}T00:00:00+09:00`);
}
