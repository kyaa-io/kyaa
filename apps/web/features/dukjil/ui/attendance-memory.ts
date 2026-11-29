/**
 * 이 기기에서 이 계정이 그 페이지에 출석한 적이 있다는 기록(날짜 하나).
 * 서버는 하루 놓치면 연속을 0으로만 돌려줘서 처음 온 사람과 놓친 사람이 같게 보인다. 그 둘을 가르는 데만 쓰고, 지워지거나 다른 기기에서는
 * 없을 수 있다(그때는 처음 온 사람의 제목이 나온다). 지갑 숫자나 보상 판단에는 쓰지 않는다.
 */
// ownerKey 끝의 세션 번호(`:0`, `:1`)는 로그인한 접속과 다음 접속에서 달라지므로 계정 부분만 키로 쓴다.
const key = (ownerKey: string, scope: string) => `kyaa:attendance-seen:${ownerKey.replace(/:\d+$/, "")}:${scope}`;

export function rememberAttended(ownerKey: string, scope: string, kstDate: string) {
  try { window.localStorage.setItem(key(ownerKey, scope), kstDate); } catch { /* 저장이 막힌 브라우저에서는 기록하지 않는다 */ }
}

export function attendedBefore(ownerKey: string, scope: string) {
  try { return Boolean(window.localStorage.getItem(key(ownerKey, scope))); } catch { return false; }
}
