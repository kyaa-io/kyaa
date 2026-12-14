// UI-SPEC-AUDIT-1214 — 결과 표(md)와 지난 회차 대비 늘어난 위반(diff) 계산. 순수 함수라 시험할 수 있다.
import { RULE_LABELS } from "./spec.mjs";

const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const rowKey = (r) => `${r.route}|${r.width}|${r.state}|${r.rule}|${r.key}`;

// 화면(route)별 위반 수. 같은 화면의 폭·상태가 달라도 한 화면으로 합쳐 센다(위반 = 규칙+키로 묶은 한 건).
export function perRoute(rows) {
  const m = new Map();
  for (const r of rows) {
    const cur = m.get(r.route) || { route: r.route, violations: 0, instances: 0, byRule: {}, widths: new Set(), states: new Set() };
    cur.violations += 1;
    cur.instances += r.count || 1;
    cur.byRule[r.rule] = (cur.byRule[r.rule] || 0) + 1;
    cur.widths.add(r.width);
    cur.states.add(r.state);
    m.set(r.route, cur);
  }
  return [...m.values()].sort((a, b) => b.violations - a.violations || b.instances - a.instances || a.route.localeCompare(b.route));
}

// (화면, 규칙) 별 위반 건수가 지난 회차보다 늘었는지. 지난 회차에 없던 화면은 '새 화면'으로 따로 묶어 낱개로 깃발을 세우지 않는다.
export function diffRuns(cur, prev) {
  if (!prev) return { baseline: true, prevAt: null, increased: [], newRoutes: [], newTotal: 0, resolvedTotal: 0 };
  const count = (rows) => {
    const m = new Map();
    for (const r of rows) m.set(`${r.route}|${r.rule}`, (m.get(`${r.route}|${r.rule}`) || 0) + 1);
    return m;
  };
  const pm = count(prev.rows || []);
  const cm = count(cur.rows);
  // 위반이 0이라 rows 에 없던 화면도 '지난 회차에 점검한 화면'이다 — measured 목록으로 판단한다.
  const prevRoutes = new Set([...(prev.measured || []), ...(prev.rows || []).map((r) => r.route)]);
  const increased = [];
  const newRoutes = new Set();
  for (const [k, n] of cm) {
    const [route, rule] = k.split("|");
    const p = pm.get(k) || 0;
    if (!prevRoutes.has(route)) {
      newRoutes.add(route);
      continue;
    }
    if (n > p) increased.push({ route, rule, prev: p, cur: n, plus: n - p });
  }
  const prevKeys = new Set((prev.rows || []).map(rowKey));
  const curKeys = new Set(cur.rows.map(rowKey));
  let newTotal = 0;
  for (const k of curKeys) if (!prevKeys.has(k)) newTotal++;
  let resolvedTotal = 0;
  for (const k of prevKeys) if (!curKeys.has(k)) resolvedTotal++;
  increased.sort((a, b) => b.plus - a.plus || a.route.localeCompare(b.route));
  return { baseline: false, prevAt: prev.startedAt || null, increased, newRoutes: [...newRoutes].sort(), newTotal, resolvedTotal };
}

// 같은 규칙·같은 부품 서명이 여러 화면에서 반복되는 위반 — 공통 부품 하나를 고치면 같이 없어진다.
export function sharedViolations(rows, minRoutes = 3) {
  const m = new Map();
  for (const r of rows) {
    const k = `${r.rule}|${r.key}`;
    const cur = m.get(k) || { rule: r.rule, key: r.key, summary: r.summary, detail: r.detail, routes: new Set(), rows: 0 };
    cur.routes.add(r.route);
    cur.rows += 1;
    m.set(k, cur);
  }
  return [...m.values()].filter((x) => x.routes.size >= minRoutes).map((x) => ({ ...x, routes: x.routes.size })).sort((a, b) => b.routes - a.routes || b.rows - a.rows);
}

export function buildReport(run, diff) {
  const md = [];
  const rows = run.rows;
  const routes = perRoute(rows);
  const instances = rows.reduce((s, r) => s + (r.count || 1), 0);
  const byRule = {};
  for (const r of rows) byRule[r.rule] = (byRule[r.rule] || 0) + 1;
  const audited = run.routes.filter((r) => r.status === "audited");
  md.push("# UI 규격 자동 계측 점검 결과", "");
  md.push(`- 실행: ${run.startedAt} · 대상 ${run.base}${run.sha ? ` (x-release-sha ${String(run.sha).slice(0, 9)})` : ""} · 브라우저 ${run.browser}`);
  md.push(`- 폭 ${run.widths.join("·")} × 상태 ${run.states.join("·")}${run.memberMissing ? " (회원 상태 파일이 없어 회원 상태는 건너뜀)" : ""}`);
  md.push(`- 점검한 화면 ${run.pagesMeasured}개(경로 패턴 ${run.routes.length}개 중 점검 ${audited.length} · 제외 ${run.routes.filter((r) => r.status === "excluded").length} · 값 못 찾음 ${run.routes.filter((r) => r.status === "unresolved").length}) · 건너뜀 ${run.skipped.length}`);
  md.push(`- 위반 ${rows.length}건(같은 규칙·같은 부품은 한 건, 반복 인스턴스 합 ${instances})`);
  md.push(diff.baseline ? "- 지난 회차 없음 — 이번 회차가 기준선이다(깃발 없음)." : `- 지난 회차(${diff.prevAt}) 대비: 늘어난 (화면·규칙) ${diff.increased.length}건 · 새 위반 ${diff.newTotal} · 사라진 위반 ${diff.resolvedTotal} · 새 화면 ${diff.newRoutes.length}`);
  md.push("");
  md.push("## 규칙별 위반 수", "", "| 규칙 | 위반 |", "|---|---|");
  for (const [rule, label] of Object.entries(RULE_LABELS)) md.push(`| ${label} (${rule}) | ${byRule[rule] || 0} |`);
  md.push("");
  if (!diff.baseline && diff.increased.length) {
    md.push("## 지난 회차보다 늘어난 위반(감독 깃발)", "", "| 화면 | 규칙 | 지난 | 이번 |", "|---|---|---|---|");
    for (const d of diff.increased.slice(0, 40)) md.push(`| ${d.route} | ${RULE_LABELS[d.rule] || d.rule} | ${d.prev} | ${d.cur} |`);
    md.push("");
  }
  const shared = sharedViolations(rows);
  md.push("## 여러 화면에 반복되는 공통 부품 위반(한 번 고치면 같이 사라짐)", "", "| 화면 수 | 규칙 | 내용 | 대상 |", "|---|---|---|---|");
  for (const s of shared.slice(0, 30)) md.push(`| ${s.routes} | ${s.rule} | ${esc(s.summary)} | ${esc((s.detail || "").slice(0, 80))} |`);
  if (!shared.length) md.push("| | | (없음) | |");
  md.push("");
  md.push("## 화면별 위반(많은 순)", "", "| 순위 | 화면 | 위반 | 인스턴스 | 규칙별 |", "|---|---|---|---|---|");
  routes.forEach((r, i) => md.push(`| ${i + 1} | ${esc(r.route)} | ${r.violations} | ${r.instances} | ${Object.entries(r.byRule).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")} |`));
  md.push("");
  md.push("## 화면별 상세", "");
  for (const r of routes) {
    md.push(`### ${r.route} — 위반 ${r.violations}건`, "", "| 폭 | 상태 | 규칙 | 내용 | 인스턴스 | 대상 | 캡처 |", "|---|---|---|---|---|---|---|");
    const list = rows.filter((x) => x.route === r.route).sort((a, b) => a.rule.localeCompare(b.rule) || (b.count || 1) - (a.count || 1));
    for (const x of list.slice(0, 60)) md.push(`| ${x.width} | ${x.state} | ${x.rule} | ${esc(x.summary)} | ${x.count || 1} | ${esc((x.detail || "").slice(0, 80))} | ${x.capture ? `![](${x.capture})` : ""} |`);
    if (list.length > 60) md.push(`| … | | | 나머지 ${list.length - 60}건은 spec-audit.json | | | |`);
    md.push("");
  }
  md.push("## 점검 목록(routes.json 요약)", "", "| 패턴 | 상태 | 비고 |", "|---|---|---|");
  for (const r of run.routes) md.push(`| ${esc(r.pattern)} | ${r.status} | ${esc(r.reason || r.concrete || "")} |`);
  md.push("");
  if (run.skipped.length) {
    md.push("## 건너뜀", "", "| 화면 | 폭 | 상태 | 이유 |", "|---|---|---|---|");
    for (const s of run.skipped) md.push(`| ${esc(s.route)} | ${s.width} | ${s.state} | ${esc(s.why)} |`);
    md.push("");
  }
  return md.join("\n");
}
