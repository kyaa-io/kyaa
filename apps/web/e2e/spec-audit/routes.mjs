// UI-SPEC-AUDIT-1214 — apps/web/app 의 page 파일에서 점검할 화면 경로 목록을 자동으로 만든다.
// 새 page.tsx 가 생기면 다음 실행부터 목록에 자동으로 들어온다(제외 목록·시드 파일은 route-config.json).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const PAGE_FILE = /^page\.(tsx|ts|jsx|js|mdx)$/;

// app 폴더를 훑어 라우트 패턴(예: /c/[slug]/notices/[noticeSlug])을 모은다. 라우트 그룹 (x) 는 주소에서 빼고, 병렬 슬롯 @x·가로채기 (.) 는 제외한다.
export function collectPatterns(appDir) {
  const found = new Set();
  const walk = (dir, segs) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isFile() && PAGE_FILE.test(e.name))) {
      const urlSegs = segs.filter((s) => !/^\(.*\)$/.test(s));
      found.add("/" + urlSegs.join("/"));
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name === "node_modules" || e.name.startsWith("_")) continue;
      if (e.name.startsWith("@")) continue;
      if (/^\(\.{1,3}\)/.test(e.name)) continue; // 가로채기 경로
      walk(path.join(dir, e.name), [...segs, e.name]);
    }
  };
  walk(appDir, []);
  return [...found].sort();
}

export const isDynamic = (pattern) => /\[/.test(pattern);
export const paramsOf = (pattern) => [...pattern.matchAll(/\[(?:\.\.\.)?([^\]]+)\]/g)].map((m) => m[1]);
export const patternRegex = (pattern) =>
  new RegExp("^" + pattern.replace(/[.*+?^${}()|\\[\]]/g, "\\$&").replace(/\\\[\\\.\\\.\\\.[^\]]+\\\]/g, ".+").replace(/\\\[[^\]]+\\\]/g, "[^/]+") + "/?$");

export function loadConfig(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

// 제외 목록과 대조해 각 패턴에 분류(audit/excluded)를 붙인다.
export function classify(patterns, config) {
  const rules = (config.exclude || []).map((r) => ({ re: new RegExp(r.pattern), reason: r.reason }));
  return patterns.map((p) => {
    const hit = rules.find((r) => r.re.test(p));
    return hit ? { pattern: p, status: "excluded", reason: hit.reason } : { pattern: p, status: "audit", dynamic: isDynamic(p) };
  });
}

// 첫 경로 조각이 같고 이름이 같은 파라미터는 한 값을 공유한다(/c/[slug] 를 풀면 /c/[slug]/brands 도 같은 값. /live/[slug] 와는 따로).
const paramKey = (pattern, name) => `${pattern.split("/")[1] || ""}:${name}`;
export function fillFromParams(pattern, paramValues) {
  let ok = true;
  const filled = pattern.replace(/\[(?:\.\.\.)?([^\]]+)\]/g, (_, name) => {
    if (paramValues[paramKey(pattern, name)]) return paramValues[paramKey(pattern, name)];
    ok = false;
    return "";
  });
  return ok ? filled : null;
}

// 이미 본 링크(href 경로) 중 패턴에 맞는 첫 번째를 고른다.
export function matchFromLinks(pattern, links) {
  const re = patternRegex(pattern);
  for (const l of links) if (re.test(l)) return l.replace(/\/$/, "") || "/";
  return null;
}

// 패턴에서 값을 뽑아 paramValues 에 기록한다(href 가 패턴에 맞을 때).
export function recordParams(pattern, concrete, paramValues) {
  const names = paramsOf(pattern);
  const re = new RegExp("^" + pattern.replace(/[.*+?^${}()|\\[\]]/g, "\\$&").replace(/\\\[\\\.\\\.\\\.[^\]]+\\\]/g, "(.+)").replace(/\\\[[^\]]+\\\]/g, "([^/]+)") + "/?$");
  const m = re.exec(concrete);
  if (!m) return;
  names.forEach((n, i) => {
    if (!paramValues[paramKey(pattern, n)]) paramValues[paramKey(pattern, n)] = m[i + 1];
  });
}
