// AUTH-SESSION-DROP-1440-1225 — 회원 상태 점검에서 "세션이 풀린 것처럼 보이는" 순간을 화면 폭·화면 모양과 상관없이 알아낸다.
// 앱은 세션 확인(GET /api/auth/cognito/session)이 AUTH_READY_DEADLINE_MS(4초) 안에 끝나지 않으면 확인이 끝날 때까지
// 회원을 비회원으로 그린다(features/auth/client/public-read-auth.ts). 세션은 살아 있고 응답만 늦은 것이다.
// 머리의 로그인 버튼으로 보면 1440 에서만, 머리가 있는 화면에서만 보이므로 응답 자체를 지켜보고 재기 전에 끝나기를 기다린다.
export const SESSION_PATH = "/api/auth/cognito/session";
export const SESSION_WAIT_MS = 15_000;

/** page 의 session 요청·응답을 지켜본다. 한 번 만들어 두고 화면을 다시 열 때마다 reset() 한다. */
export function watchSession(page, { path = SESSION_PATH } = {}) {
  let requested = 0;
  let statuses = [];
  let waiters = [];
  let firstAt = 0, lastAt = 0;
  const is = (url) => {
    try { return new URL(url).pathname === path; } catch { return false; }
  };
  const release = () => { const w = waiters; waiters = []; for (const done of w) done(); };
  page.on("request", (req) => { if (!is(req.url())) return; requested++; firstAt = firstAt || Date.now(); });
  page.on("response", (res) => {
    if (!is(res.url())) return;
    statuses.push(res.status());
    lastAt = Date.now();
    release();
  });
  page.on("requestfailed", (req) => {
    if (!is(req.url())) return;
    statuses.push(0);
    lastAt = Date.now();
    release();
  });
  const answered = () => statuses.length >= requested && requested > 0;
  return {
    reset() { requested = 0; statuses = []; firstAt = 0; lastAt = 0; release(); },
    /** 요청이 나간 뒤 응답이 올 때까지(최대 ms) 기다린다. 요청이 아예 없으면 기다리지 않는다(세션을 묻지 않는 화면). */
    async wait(ms = SESSION_WAIT_MS) {
      const until = Date.now() + ms;
      // 요청이 아직 안 나갔을 수 있어 짧게 한 번 기다린다.
      if (requested === 0) await new Promise((r) => setTimeout(r, 1500));
      while (requested > 0 && !answered() && Date.now() < until) {
        await new Promise((resolve) => { waiters.push(resolve); setTimeout(resolve, Math.min(500, Math.max(0, until - Date.now()))); });
      }
    },
    /** none: 세션을 묻지 않음 · ok: 마지막 응답 200 · denied: 401/403 · error: 그 밖 · pending: 응답이 오지 않음 */
    result() {
      if (requested === 0) return "none";
      if (!answered()) return "pending";
      const last = statuses[statuses.length - 1];
      if (last === 200) return "ok";
      return last === 401 || last === 403 ? "denied" : "error";
    },
    /** 첫 요청이 나간 뒤 마지막 응답까지 걸린 ms(응답이 없으면 null) */
    elapsedMs: () => (firstAt && lastAt ? lastAt - firstAt : null),
    statuses: () => [...statuses],
  };
}
