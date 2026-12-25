// 화면 린트의 "실패로 세는 것"을 정하는 순수 함수 모음(브라우저·git 없이 시험한다).
//   설정 검사(경로 누락) · 화면 판정(인증 우회·측정 0개·고유 요소 없음) · 기준선 낮추기 전용 병합.
// 위반 값 자체의 판정은 ds-runtime-lint-core.mjs, 화면 열기는 ds-runtime-lint.mjs.

export const LOGIN_PATH = /^\/(login|signin|sign-in)(\/|$)/;
export const AUTH_MODES = ['session'];

const problem = (screen, width, kind, msg) => ({ screen, width, kind, msg });
const pathOf = (p) => new URL(p, 'http://local.invalid').pathname;

// ---- 설정 검사: 화면 목록이 실제 코드와 어긋나면(옮긴 폴더·오타·빠진 고유 요소) 조용히 건너뛰지 않고 실패시킨다.
export function validateScreenConfig(config, files) {
  const out = [];
  const seen = new Set();
  const widthsOk = (w) => Array.isArray(w) && w.length > 0 && w.every((n) => Number.isInteger(n) && n > 0);
  if (!widthsOk(config.widths)) out.push(problem('*', 0, 'config', 'widths 가 올바른 폭 목록이 아니다'));
  for (const s of config.screens || []) {
    const id = s.id || '(id 없음)';
    if (!s.id || seen.has(s.id)) out.push(problem(id, 0, 'config', '화면 id 가 없거나 겹친다'));
    seen.add(s.id);
    if (!/^\/[^\s]*$/.test(s.path || '')) out.push(problem(id, 0, 'config', `path ${JSON.stringify(s.path)} 가 / 로 시작하는 주소가 아니다`));
    if (s.widths && !widthsOk(s.widths)) out.push(problem(id, 0, 'config', 'widths 가 올바른 폭 목록이 아니다'));
    if (s.auth !== undefined && !AUTH_MODES.includes(s.auth)) out.push(problem(id, 0, 'config', `auth 는 ${AUTH_MODES.join('·')} 만 쓴다`));
    if (!Array.isArray(s.sources) || !s.sources.length) out.push(problem(id, 0, 'config', 'sources 가 비었다(바뀐 파일이 이 화면을 열지 못한다)'));
    for (const p of s.sources || []) if (!files.some((f) => f.startsWith(p))) out.push(problem(id, 0, 'missing-path', `sources 경로 ${p} 에 해당하는 파일이 없다(폴더를 옮겼거나 오타)`));
    if (s.strict && !(s.expect || []).length) out.push(problem(id, 0, 'config', 'strict 화면은 expect(고유 요소)를 하나 이상 적어야 한다'));
    for (const e of s.expect || []) if (!e || typeof e.selector !== 'string' || !e.selector) out.push(problem(id, 0, 'config', 'expect 항목에 selector 가 없다'));
  }
  for (const p of config.shared || []) if (!files.some((f) => f.startsWith(p))) out.push(problem('*', 0, 'missing-path', `shared 경로 ${p} 에 해당하는 파일이 없다`));
  return out;
}

// 화면이 열릴 폭. 화면이 폭을 정해 두면(성장 탭: 390·1440) 실행 옵션으로 줄이지 못한다.
export function widthsFor(screen, optWidths, configWidths) {
  return screen.widths || optWidths || configWidths;
}

// 한 화면·폭을 열었을 때의 결과를 판정한다. got = { skipped?, status, finalUrl, nodeCount, expectFound: [{selector,min,found,label}], textMissing: [regex 문자열] }
export function judgeCapture(screen, width, got) {
  const out = [];
  if (got.skipped) {
    if (screen.strict) out.push(problem(screen.id, width, 'not-opened', `열리지 않았다(${got.skipped})`));
    return { problems: out, measurable: false };
  }
  let final = '';
  try { final = new URL(got.finalUrl).pathname; } catch { /* 주소를 못 읽으면 아래 판정이 막는다 */ }
  if (LOGIN_PATH.test(final) && !LOGIN_PATH.test(pathOf(screen.path))) {
    out.push(problem(screen.id, width, 'auth-bypass', `${screen.path} 가 로그인 화면(${final})으로 넘어갔다. 그 화면의 값을 ${screen.id} 로 재면 안 된다${screen.auth ? '(세션이 만료됐거나 계정이 맞지 않는다)' : '(auth: "session" 으로 분리하고 세션으로 연다)'}`));
    return { problems: out, measurable: false };
  }
  if (!got.nodeCount) {
    out.push(problem(screen.id, width, 'zero-measure', '잰 요소가 0개다(빈 화면이거나 수집이 실패했다)'));
    return { problems: out, measurable: false };
  }
  for (const e of got.expectFound || []) {
    if (e.found < (e.min ?? 1)) out.push(problem(screen.id, width, 'expect-missing', `고유 요소 ${e.label || e.selector} 가 ${e.found}개(최소 ${e.min ?? 1}개). 화면이 아직 안 떴거나 구조가 바뀌었다`));
  }
  for (const t of got.textMissing || []) out.push(problem(screen.id, width, 'expect-missing', `화면 글에 ${t} 가 없다`));
  return { problems: out, measurable: true };
}

// 세션 화면: 세션 없이는 열지 않는다(로그인 화면을 이 화면 값으로 재는 일을 막는다).
export function splitByAuth(screens, hasSession) {
  const runnable = [];
  const authSkipped = [];
  for (const s of screens) (s.auth && !hasSession ? authSkipped : runnable).push(s);
  return { runnable, authSkipped };
}

// ---- 기준선: 낮추기 전용 -----------------------------------------------------------------------------------------
// 실행한 화면·폭의 키만 본다. 기준선보다 개수가 줄거나 사라진 키는 반영하고, 늘거나 새로 생긴 키는 올리지 않고 돌려준다.
// seedScreens 에 든 화면이 기준선에 키가 하나도 없을 때(처음 등록)만 그 화면의 현재 값을 그대로 동결한다.
export function lowerOnlyKeys(oldKeys, freshKeys, screens, widths, seedScreens = []) {
  const inScope = (k) => { const [s, w] = k.split('|'); return screens.includes(s) && widths.includes(Number(w)); };
  const hadScreen = (s) => Object.keys(oldKeys).some((k) => k.split('|')[0] === s);
  const keys = {};
  const raised = [];
  let lowered = 0;
  let dropped = 0;
  for (const [k, n] of Object.entries(oldKeys)) {
    if (!inScope(k)) { keys[k] = n; continue; }
    const now = freshKeys[k];
    if (now === undefined) { dropped += 1; continue; }
    if (now > n) raised.push({ key: k, was: n, now });
    if (now < n) lowered += 1;
    keys[k] = Math.min(n, now);
  }
  let seeded = 0;
  const seededScreens = new Set();
  for (const [k, n] of Object.entries(freshKeys)) {
    if (oldKeys[k] !== undefined || !inScope(k)) continue;
    const screen = k.split('|')[0];
    if (seedScreens.includes(screen) && !hadScreen(screen)) { keys[k] = n; seeded += 1; seededScreens.add(screen); } else raised.push({ key: k, was: 0, now: n });
  }
  return { keys: Object.fromEntries(Object.entries(keys).sort(([a], [b]) => (a < b ? -1 : 1))), raised, lowered, dropped, seeded, seededScreens: [...seededScreens] };
}

// ---- CI: 기준선 파일이 기준 커밋보다 올라가지 않았는지 ------------------------------------------------------------
// base/head: { 키: 개수 } 평평한 맵. 개수가 늘거나 새로 생긴 키는 "올림"이다. 같은 키가 다른 곳에서 그만큼 줄었으면(파일 이동·이름 바꿈) 총합이 같으므로 허용한다.
// allowedNew(key) 가 true 면 올림으로 세지 않는다(새로 등록한 화면·새로 만든 규칙의 처음 동결).
export function raisedKeys(base, head, allowedNew = () => false) {
  const pool = new Map();
  const bare = (k) => k.slice(k.indexOf('\u0000') + 1);
  for (const [k, n] of Object.entries(base)) {
    const drop = n - (head[k] ?? 0);
    if (drop > 0) pool.set(bare(k), (pool.get(bare(k)) || 0) + drop);
  }
  const out = [];
  for (const [k, n] of Object.entries(head)) {
    let extra = n - (base[k] ?? 0);
    if (extra <= 0) continue;
    if (base[k] === undefined && allowedNew(k)) continue;
    const have = pool.get(bare(k)) || 0;
    const used = Math.min(have, extra);
    if (used) pool.set(bare(k), have - used);
    extra -= used;
    if (extra > 0) out.push({ key: k, was: base[k] ?? 0, now: n });
  }
  return out;
}

// design-lint 기준선(files[경로][규칙|세부] = 개수) 낮추기 전용 병합. scanned = { 경로: Map(규칙|세부 → 개수) }.
// 줄거나 사라진 키만 반영하고 늘거나 새로 생긴 키는 raised 로 돌려준다. seedRules 에 적은 규칙은 기준선에 그 규칙이 아직 없을 때(새로 만든 규칙)만 현재 값을 동결한다.
// promoteRules 에 적은 규칙(집계만 하다가 막는 규칙으로 올리는 것)은 한 번만 지금 값으로 다시 동결한다(늘어난 값도 받는다).
export function lowerOnlyFiles(oldBaseline, scanned, seedRules = [], promoteRules = []) {
  if (!oldBaseline) { // 기준선 파일이 아직 없으면 처음 만드는 것이다(올림이 아니다)
    const files = Object.fromEntries(Object.entries(scanned).filter(([, m]) => m.size).map(([f, m]) => [f, Object.fromEntries([...m])]));
    return { files, raised: [], lowered: 0 };
  }
  const oldFiles = oldBaseline?.files || {};
  const known = new Set(Object.keys(oldBaseline?.rules || {}));
  const ruleOf = (k) => k.slice(0, k.indexOf('|'));
  const files = {};
  const raised = [];
  let lowered = 0;
  for (const f of new Set([...Object.keys(oldFiles), ...Object.keys(scanned)])) {
    const old = oldFiles[f] || {};
    const now = scanned[f] || new Map();
    const out = {};
    for (const [k, n] of Object.entries(old)) {
      const c = now.get(k) ?? 0;
      if (promoteRules.includes(ruleOf(k))) { if (c > 0) out[k] = c; if (c < n) lowered += 1; continue; }
      if (c > n) raised.push({ file: f, key: k, was: n, now: c });
      if (c < n) lowered += 1;
      if (Math.min(c, n) > 0) out[k] = Math.min(c, n);
    }
    for (const [k, c] of now) {
      if (old[k] !== undefined) continue;
      if ((seedRules.includes(ruleOf(k)) && !known.has(ruleOf(k))) || promoteRules.includes(ruleOf(k))) out[k] = c; else raised.push({ file: f, key: k, was: 0, now: c });
    }
    if (Object.keys(out).length) files[f] = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  return { files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))), raised, lowered };
}
