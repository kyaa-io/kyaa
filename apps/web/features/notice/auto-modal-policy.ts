/**
 * 사용자가 열지 않았는데 저절로 뜨는 안내 창(홍보·이벤트·발표·첫 안내)의 공통 규칙.
 *  1. 한 세션(탭)에 한 창만: 먼저 뜬 창이 자리를 잡으면 다른 자동 창은 그 세션에서 뜨지 않는다.
 *  2. 발표·결과 안내는 기한이 지나면 더 뜨지 않는다(`announcementActive`).
 *  3. 닫은 안내를 다시 띄우는 일은 각 창이 계정(서버)·기기(localStorage)에 기억해 막는다.
 * 로그인 직후 결과·등급 축하처럼 사용자가 방금 한 행동의 결과는 이 규칙을 거치지 않는다.
 */
export const ANNOUNCEMENT_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

const SLOT_KEY = "kyaa:auto-modal:session";
let owner: string | null = null;

export function announcementActive(publishedAt: string | null | undefined, now: number, windowMs = ANNOUNCEMENT_WINDOW_MS) {
  const at = publishedAt ? Date.parse(publishedAt) : NaN;
  return Number.isFinite(at) && now >= at && now - at < windowMs;
}

/** 자리가 비었거나 이미 이 창이 쥐고 있을 때만 true. 이 세션에서 한 번 쥔 자리는 새로고침해도 돌려주지 않는다. */
export function claimAutoModalSlot(id: string) {
  if (owner === id) return true;
  let stored: string | null = null;
  try { stored = window.sessionStorage.getItem(SLOT_KEY); } catch { /* 저장소가 막히면 이 화면 안에서만 지킨다. */ }
  if (owner !== null || stored !== null) return false;
  owner = id;
  try { window.sessionStorage.setItem(SLOT_KEY, id); } catch { /* 위와 같음 */ }
  return true;
}

export function resetAutoModalSlotForTests() {
  owner = null;
  try { window.sessionStorage.removeItem(SLOT_KEY); } catch { /* 시험 환경 */ }
}
