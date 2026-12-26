#!/usr/bin/env node
// FEATURE-MAP-1129: docs/feature-map.json(기계용 화면 지도)을 읽고 검사하고, 사람이 읽는 docs/feature-map.md 를 만든다.
//
//   node apps/web/scripts/feature-map.mjs check              지도와 실제 화면이 맞는지 검사(CI 와 같은 검사)
//   node apps/web/scripts/feature-map.mjs write              docs/feature-map.md 를 다시 만든다
//   node apps/web/scripts/feature-map.mjs find <주소|글자>    사진 속 주소나 보이는 글자로 후보 화면을 찾는다
//   node apps/web/scripts/feature-map.mjs capture <id> [--port 3420] [--out 폴더] [--locale ko]   화면·상태별 캡처 명령을 출력한다
//   node apps/web/scripts/feature-map.mjs capture --all [--out 폴더]                               모든 화면의 대표 캡처 명령
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = "apps/web/app";
const MAP_JSON = "docs/feature-map.json";
const MAP_MD = "docs/feature-map.md";
const SOURCE_DIRS = ["apps/web/app", "apps/web/features", "apps/web/components"];
const NON_SCREEN = new Set(["redirect", "modal", "callback"]);
const TOOL = "node apps/web/scripts/feature-map.mjs";

export function loadMap(root = ROOT) {
  return JSON.parse(readFileSync(join(root, MAP_JSON), "utf8"));
}

function walk(dir, visit) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, visit);
    else visit(path);
  }
}

/** page.tsx 한 장이 가리키는 주소. (page) 같은 묶음 폴더는 주소에 들어가지 않는다. */
export function routeOf(file) {
  const segments = file.slice(APP.length + 1).split("/").slice(0, -1).filter(segment => !/^\([a-z]+\)$/.test(segment));
  return `/${segments.join("/")}`;
}

/** 옛 주소를 다른 곳으로 보내는 route.ts 인가(지도의 file 칸으로 본다). */
export function isMoveHandler(file) {
  return typeof file === "string" && file.startsWith(`${APP}/`) && file.endsWith("/route.ts");
}

/** 실제 page.tsx 를 모두 모은다. 관리자 화면(/admin)은 따로 센다. */
export function discoverRoutes(root = ROOT) {
  const user = [];
  const admin = [];
  walk(join(root, APP), path => {
    if (!path.endsWith("/page.tsx")) return;
    const file = relative(root, path);
    const route = routeOf(file);
    (route === "/admin" || route.startsWith("/admin/") ? admin : user).push({ route, file });
  });
  return { user, admin };
}

function readSources(root) {
  const files = [];
  for (const dir of SOURCE_DIRS) {
    walk(join(root, dir), path => {
      if (/\.(tsx?|jsx?)$/.test(path) && !/\.test\.[tj]sx?$/.test(path)) files.push(readFileSync(path, "utf8"));
    });
  }
  return files.join("\n");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 선택자 하나(쉼표로 나눈 조각)가 소스에 실제로 있는 표식을 가리키는지 확인한다. */
export function selectorProblem(part, source) {
  const text = part.trim();
  let match = /^\[data-testid="([^"]+)"\]$/.exec(text);
  if (match) return new RegExp(`data-testid=[^\\n]*${escapeRegExp(match[1])}`).test(source) ? null : `data-testid "${match[1]}" 가 소스에 없다`;
  match = /^#([A-Za-z][\w-]*)$/.exec(text);
  if (match) return new RegExp(`\\bid=\\{?["'\`]${escapeRegExp(match[1])}["'\`]|Id=["']${escapeRegExp(match[1])}["']`).test(source) ? null : `id "${match[1]}" 가 소스에 없다`;
  match = /^\[(data-[a-z0-9-]+)(?:="([^"]*)")?\]$/.exec(text);
  if (match) {
    const [, attribute, value] = match;
    if (!new RegExp(`${attribute}(?![\\w-])`).test(source)) return `${attribute} 가 소스에 없다`;
    if (value && !new RegExp(`${attribute}=[^\\n]*${escapeRegExp(value)}`).test(source)) return `${attribute}="${value}" 가 소스에 없다`;
    return null;
  }
  return `알 수 없는 선택자 모양: ${text}`;
}

function routePattern(route) {
  return new RegExp(`^${route.split("/").map(segment => (/^\[.+\]$/.test(segment) ? "[^/]+" : escapeRegExp(segment))).join("/")}$`);
}

/** 지도와 실제 화면이 어긋난 곳을 문장으로 돌려준다. 빈 배열이면 맞는 것이다. */
export function checkMap(map, root = ROOT) {
  const problems = [];
  const { user, admin } = discoverRoutes(root);
  const mapped = new Map();
  const ids = new Set();
  const accessKinds = new Set(Object.keys(map.accessKinds ?? {}));
  const recipes = new Set(Object.keys(map.recipes ?? {}));
  for (const screen of map.screens) {
    const where = `${screen.id ?? "(id 없음)"} ${screen.route ?? ""}`.trim();
    if (!screen.id || ids.has(screen.id)) problems.push(`${where}: id 가 없거나 겹친다`);
    ids.add(screen.id);
    if (mapped.has(screen.route)) problems.push(`${where}: 같은 주소가 두 번 있다`);
    mapped.set(screen.route, screen);
    if (!screen.name?.ko || !screen.name?.en) problems.push(`${where}: 화면 이름(ko·en)이 없다`);
    if (!screen.group) problems.push(`${where}: group 이 없다`);
    if (!accessKinds.has(screen.access)) problems.push(`${where}: access "${screen.access}" 는 accessKinds 에 없다`);
    if (screen.route === "/admin" || screen.route.startsWith("/admin/")) problems.push(`${where}: 관리자 화면은 지도에서 제외한다`);
    if (screen.access === "redirect" && !screen.redirectsTo) problems.push(`${where}: redirect 인데 redirectsTo 가 없다`);
    if (!NON_SCREEN.has(screen.access) && /\[/.test(screen.route) && !screen.example && !screen.exampleHow) problems.push(`${where}: 동적 주소인데 example·exampleHow 가 없다`);
    if (screen.example && !routePattern(screen.route).test(screen.example.split(/[?#]/)[0])) problems.push(`${where}: example "${screen.example}" 가 주소 모양과 맞지 않는다`);
    const stateIds = new Set();
    for (const state of screen.states ?? []) {
      if (stateIds.has(state.id)) problems.push(`${where}: 상태 id "${state.id}" 가 겹친다`);
      stateIds.add(state.id);
      if (!state.ko) problems.push(`${where}: 상태 ${state.id} 의 이름이 없다`);
      if (!state.recipe && !state.how) problems.push(`${where}: 상태 ${state.id} 에 만드는 방법(recipe·how)이 없다`);
      if (state.recipe && !recipes.has(state.recipe)) problems.push(`${where}: 상태 ${state.id} 의 recipe "${state.recipe}" 가 recipes 에 없다`);
    }
    if (!NON_SCREEN.has(screen.access) && !(screen.states ?? []).length) problems.push(`${where}: 상태가 하나도 없다`);
  }
  const onDisk = new Map(user.map(item => [item.route, item.file]));
  // 옛 주소 이동은 page.tsx 가 아니라 route.ts(주소 처리기)일 수 있다. 지도가 가리킨 그 파일이 그 주소에 실제로 있으면 화면으로 센다.
  for (const screen of map.screens) {
    if (screen.access === "redirect" && isMoveHandler(screen.file) && routeOf(screen.file) === screen.route && existsSync(join(root, screen.file))) onDisk.set(screen.route, screen.file);
  }
  for (const [route, file] of onDisk) {
    const screen = mapped.get(route);
    if (!screen) problems.push(`지도에 없는 화면: ${route} (${file}) — docs/feature-map.json 에 추가한다`);
    else if (screen.file !== file) problems.push(`${screen.id}: file 이 ${screen.file} 인데 실제는 ${file}`);
  }
  for (const route of mapped.keys()) if (!onDisk.has(route)) problems.push(`지도에는 있는데 화면이 없다: ${route}`);
  if (!admin.length) problems.push("관리자 화면을 하나도 찾지 못했다(검사 자체가 틀어졌을 수 있다)");
  const source = readSources(root);
  for (const screen of map.screens) {
    const sectionIds = new Set();
    for (const section of screen.sections ?? []) {
      if (sectionIds.has(section.id)) problems.push(`${screen.id}: 구역 id "${section.id}" 가 겹친다`);
      sectionIds.add(section.id);
      for (const part of section.selector.split(",")) {
        const problem = selectorProblem(part, source);
        if (problem) problems.push(`${screen.id}.${section.id}: ${problem}`);
      }
    }
  }
  return problems;
}

const ACCESS_LABEL = { public: "공개", "guest-prompt": "열림·로그인 안내", member: "로그인 필요", operator: "운영자", token: "링크·토큰", redirect: "이동", callback: "되돌아오기", modal: "모달" };
const GROUP_LABEL = { home: "홈·랭킹·갤러리", benefits: "덕질(굿즈)", event: "이벤트", chemi: "케미", fanpage: "팬페이지", groups: "모임·둘러보기", my: "MY", passport: "패스포트·스탬프", live: "LIVE", notice: "공지", guide: "가이드", legal: "약관·안내", auth: "로그인·가입", connect: "연결·행사", share: "공유·초대", operator: "운영자", misc: "그 밖", modal: "병렬 모달 자리" };

function cell(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

/** 사람이 읽는 판. 지도 JSON 에서 그대로 만들기 때문에 손으로 고치지 않는다. */
export function renderMarkdown(map) {
  const lines = [];
  lines.push("# kyaa 화면 지도 (feature map)", "");
  lines.push(`<!-- 이 파일은 \`${TOOL} write\` 가 docs/feature-map.json 에서 만든다. 손으로 고치지 않는다. -->`, "");
  lines.push(map.purpose, "");
  lines.push(`사용자 화면 ${map.screens.length}개. 관리자(\`${map.adminExcluded.prefix}\`)는 제외한다: ${map.adminExcluded.reason}`, "");
  lines.push("## 사진 한 장으로 화면 찾기 (초안)", "");
  lines.push(`1. 사진에 주소창이 보이면 \`${TOOL} find '<주소>'\` — 주소 모양(\`[slug]\` 같은 자리)까지 맞춰 화면을 찾는다.`);
  lines.push(`2. 주소가 안 보이면 사진 속 글자(제목·버튼·구역 이름)로 \`${TOOL} find '<글자>'\` — 화면 이름·키워드·구역 이름에서 후보를 점수 순으로 보여 준다.`);
  lines.push(`3. 후보마다 \`${TOOL} capture <id> --port <포트>\` 가 출력하는 명령으로 **사진과 같은 폭(폰 390·PC 1440)·같은 언어·같은 상태**의 화면을 찍어 사진과 나란히 본다. 머리·하단 내비 모양, 구역 순서, 구역 제목 글자가 맞으면 그 화면이다.`);
  lines.push("4. 사진의 상태(로그아웃·빈 상태·포인트 있음·운영자 등)는 그 화면의 `states` 가 알려 주는 계정으로 만든다.");
  lines.push("5. 어느 후보도 맞지 않으면 지도에 없는 화면이거나 모달·팝오버 안일 수 있다. 새 화면이 지도에 없으면 CI 가 실패하므로 지도를 먼저 고치고, 제보에는 화면 id 를 적는다.");
  lines.push(`6. 화면별 대표 캡처 모음은 아직 저장소에 두지 않는다. 필요하면 \`${TOOL} capture --all --out <폴더>\` 가 출력하는 명령으로 찍어 쓴다(미검증 초안).`, "");
  lines.push("## 접근 종류", "");
  lines.push("| 값 | 뜻 |", "| --- | --- |");
  for (const [key, text] of Object.entries(map.accessKinds)) lines.push(`| \`${key}\` | ${cell(text)} |`);
  lines.push("", "## 상태를 만드는 공통 방법", "");
  lines.push("| 이름 | 방법 |", "| --- | --- |");
  for (const [key, text] of Object.entries(map.recipes)) lines.push(`| \`${key}\` | ${cell(text)} |`);
  lines.push("", `로컬 시험 계정: ${map.seedAccounts.note}`, "");
  lines.push("| 계정 | 데이터 |", "| --- | --- |");
  for (const [key, text] of Object.entries(map.seedAccounts.accounts)) lines.push(`| \`${key}\` | ${cell(text)} |`);
  lines.push("", `DEV: ${map.seedAccounts.dev}`, "");
  lines.push("## 캡처 명령 틀", "");
  for (const [key, text] of Object.entries(map.captureTemplates)) {
    if (key === "widths") lines.push(`- 폭: ${Object.entries(text).map(([width, size]) => `${width} → ${size}`).join(", ")}`);
    else if (key === "note") lines.push(`- ${text}`);
    else lines.push(`- ${key}: \`${text}\``);
  }
  lines.push("", "## 알려진 한계", "");
  for (const text of map.limits) lines.push(`- ${text}`);
  const groups = new Map();
  for (const screen of map.screens) groups.set(screen.group, [...(groups.get(screen.group) ?? []), screen]);
  for (const [group, screens] of groups) {
    lines.push("", `## ${GROUP_LABEL[group] ?? group}`, "");
    lines.push("| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |", "| --- | --- | --- | --- | --- | --- | --- |");
    for (const screen of screens) {
      const route = screen.redirectsTo ? `\`${screen.route}\` → ${screen.redirectsTo}` : `\`${screen.route}\``;
      const sections = (screen.sections ?? []).map(section => `${section.ko}: \`${section.selector}\``).join("<br>");
      const states = (screen.states ?? []).map(state => state.id).join(" · ");
      lines.push(`| ${cell(route)} | \`${screen.id}\` | ${cell(screen.name.ko)} / ${cell(screen.name.en)} | ${ACCESS_LABEL[screen.access] ?? screen.access} | ${cell((screen.gate ?? []).join(", "))} | ${cell(states)} | ${cell(sections)} |`);
    }
  }
  lines.push("", "## 화면별 메모와 따로 만드는 상태 (공통 방법이 아닌 것만)", "");
  for (const screen of map.screens) {
    const own = (screen.states ?? []).filter(state => state.how);
    const extra = [];
    if (screen.exampleHow) extra.push(`예시 주소: ${screen.exampleHow}`);
    if (screen.note) extra.push(screen.note);
    if (!own.length && !extra.length) continue;
    lines.push(`- \`${screen.id}\` ${screen.name.ko}`);
    for (const text of extra) lines.push(`  - ${text}`);
    for (const state of own) lines.push(`  - ${state.id}(${state.ko}): ${state.how}`);
  }
  lines.push("");
  return lines.join("\n");
}

function normalize(text) {
  return text.toLowerCase().replace(/\s+/g, "");
}

/** 주소(전체 URL 포함)나 보이는 글자로 후보 화면을 점수 순으로 돌려준다. */
export function findScreens(map, query) {
  const text = query.trim();
  let path = null;
  try {
    path = new URL(text).pathname;
  } catch {
    if (text.startsWith("/")) path = text.split(/[?#]/)[0];
  }
  if (path !== null) {
    const target = path.length > 1 ? path.replace(/\/$/, "") : path;
    const hits = map.screens.filter(screen => !screen.route.startsWith("/@modal") && routePattern(screen.route).test(target));
    // 고정 주소가 [slug] 같은 자리보다 앞선다.
    return hits.map(screen => ({ screen, score: screen.route.includes("[") ? 50 : 100, why: "주소 일치" })).sort((a, b) => b.score - a.score);
  }
  const needle = normalize(text);
  if (!needle) return [];
  const results = [];
  for (const screen of map.screens) {
    let score = 0;
    const reasons = [];
    const check = (value, weight, label) => {
      const hay = normalize(value ?? "");
      if (hay && (hay.includes(needle) || (needle.length >= 2 && needle.includes(hay)))) {
        score += weight;
        reasons.push(`${label}: ${value}`);
      }
    };
    check(screen.name.ko, 40, "이름");
    check(screen.name.en, 40, "이름");
    for (const keyword of screen.keywords ?? []) check(keyword, 30, "키워드");
    for (const section of screen.sections ?? []) check(section.ko, 20, "구역");
    for (const state of screen.states ?? []) check(state.ko, 10, "상태");
    check(screen.route, 10, "주소");
    if (score) results.push({ screen, score, why: reasons.slice(0, 3).join(" · ") });
  }
  return results.sort((a, b) => b.score - a.score);
}

const LOCAL_ACCOUNTS = { fan: "fan", gold: "fan-gold", creator: "creator", admin: "admin" };

/** 화면·상태·폭별 캡처 명령. 지도에 적힌 틀을 채울 뿐이며 실행은 하지 않는다. */
export function captureCommands(map, screen, options = {}) {
  if (NON_SCREEN.has(screen.access)) return [];
  const { port = "<포트>", out = "<폴더>", locale = "ko" } = options;
  const base = screen.example ?? `<${screen.exampleHow ? `예시 주소: ${screen.exampleHow}` : "경로"}>`;
  const path = `${base}${base.includes("?") ? "&" : "?"}locale=${locale}`;
  const commands = [];
  for (const state of screen.states ?? []) {
    for (const width of Object.keys(map.captureTemplates.widths)) {
      let command;
      if (state.recipe === "guest") command = map.captureTemplates.devGuest;
      else if (state.recipe === "devlogin") command = map.captureTemplates.devLogin;
      else if (state.recipe && LOCAL_ACCOUNTS[state.recipe]) command = map.captureTemplates.localLogin.replace("<계정>", LOCAL_ACCOUNTS[state.recipe]);
      else continue;
      const file = `${out}/${screen.id}-${state.id}-${width}-${locale}.png`;
      command = command.replace("<경로>", path).replace("<폭>", width).replace("<폭x높이>", map.captureTemplates.widths[width]).replace("<포트>", String(port)).replace("<파일.png>", file);
      commands.push({ state: state.id, width, command });
    }
  }
  return commands;
}

function main(argv) {
  const [command, ...rest] = argv;
  const map = loadMap();
  if (command === "check") {
    const problems = checkMap(map);
    if (problems.length) {
      console.error(`화면 지도가 실제와 어긋난다(${problems.length}건):`);
      for (const problem of problems) console.error(`- ${problem}`);
      return 1;
    }
    const current = existsSync(join(ROOT, MAP_MD)) ? readFileSync(join(ROOT, MAP_MD), "utf8") : "";
    if (renderMarkdown(map) !== current) {
      console.error(`${MAP_MD} 가 ${MAP_JSON} 와 다르다. ${TOOL} write 로 다시 만든다.`);
      return 1;
    }
    console.log(`화면 지도 OK: 사용자 화면 ${map.screens.length}개가 실제 라우트와 같다.`);
    return 0;
  }
  if (command === "write") {
    writeFileSync(join(ROOT, MAP_MD), renderMarkdown(map));
    console.log(`${MAP_MD} 를 만들었다.`);
    return 0;
  }
  if (command === "find") {
    const hits = findScreens(map, rest.join(" "));
    if (!hits.length) {
      console.log("후보 없음. 모달·팝오버 안이거나 지도에 없는 화면일 수 있다. docs/feature-map.md 의 '사진 한 장으로 화면 찾기' 5번을 본다.");
      return 1;
    }
    for (const { screen, score, why } of hits.slice(0, 8)) console.log(`${String(score).padStart(3)}  ${screen.id}  ${screen.route}  ${screen.name.ko}  [${ACCESS_LABEL[screen.access]}]  ${why}`);
    return 0;
  }
  if (command === "capture") {
    const option = name => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
    const options = { port: option("--port"), out: option("--out"), locale: option("--locale") };
    const key = rest.find((item, index) => !item.startsWith("--") && !rest[index - 1]?.startsWith("--"));
    const targets = rest.includes("--all") ? map.screens : map.screens.filter(screen => screen.id === key);
    if (!targets.length) {
      console.error(`화면을 찾지 못했다. ${TOOL} find <글자·주소> 로 id 를 먼저 찾는다.`);
      return 1;
    }
    for (const screen of targets) {
      for (const { state, width, command: text } of captureCommands(map, screen, options)) console.log(`# ${screen.id} · ${state} · ${width}\n${text}`);
    }
    return 0;
  }
  console.error(`사용법: ${TOOL} check | write | find <주소|글자> | capture <id> [--port N] [--out 폴더] [--locale ko|en] | capture --all`);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
