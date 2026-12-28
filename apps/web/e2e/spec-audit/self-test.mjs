#!/usr/bin/env node
// UI-SPEC-AUDIT-1214 — 측정 규칙 시험: 서버·DB 없이 시험 화면(setContent)에 잡아야 할 것과 잡지 말아야 할 것을 넣고 확인한다.
//   node apps/web/e2e/spec-audit/self-test.mjs
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findHeadlessShell } from "./browser.mjs";
import { SPEC } from "./spec.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const MEASURE = readFileSync(path.join(here, "measure.js"), "utf8");
const ICON = (c = "") => `<svg class="${c}" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/></svg>`;

// 같은 배치를 svg · 장식 img(alt 없음) · 장식 배경 그림 칸 셋으로 그려 같은 판정이 나오는지 본다(12/27 /s/x 단계 그림).
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const ART = {
  svg: (c, w, st = "") => `<svg class="${c}" width="${w}" height="${w}" viewBox="0 0 16 16" style="${st}"><circle cx="8" cy="8" r="7"/></svg>`,
  img: (c, w, st = "") => `<img class="${c}" alt="" width="${w}" height="${w}" src="${PNG}" style="${st}">`,
  bg: (c, w, st = "") => `<span class="${c}" aria-hidden="true" style="display:block;width:${w}px;height:${w}px;background-image:linear-gradient(#f0a,#0af);${st}"></span>`,
};
const TWO = (name) => `<span class="txt"><span>${name} 01</span><span>둘째 줄 글자</span></span>`;
const ALIGN_ROWS = ["svg", "img", "bg"].map((k) => [
  // ① 두 줄 묶음 가운데 정렬(번호 + 제목, 그림 32) = 통과
  `<div class="blk ctr-${k}">${ART[k](`a-ctr-${k}`, 32)}${TWO(`ctr-${k}`)}</div>`,
  // 첫 줄에 맞춘 그림도 통과(한 줄 글 옆 그림과 같은 기준)
  `<div class="blk top-${k}">${ART[k](`a-top-${k}`, 16, "margin-top:2px")}${TWO(`top-${k}`)}</div>`,
  // 여러 줄인데 첫 줄(중심 10)·묶음 가운데(중심 22) 어느 쪽에도 안 맞는 그림(중심 16, 둘 다 6px 어긋남) = 위반
  `<div class="blk bad-${k}" style="align-items:flex-start">${ART[k](`a-bad-${k}`, 20, "margin-top:6px")}${TWO(`bad-${k}`)}</div>`,
  // ② 한 줄 글 옆에서 3px 어긋난 그림 = 위반(한 줄 기존 검출 유지)
  `<div class="blk one-${k}" style="align-items:flex-start">${ART[k](`a-one-${k}`, 16, "margin-top:7px")}<span style="font-size:16px;line-height:24px">one-${k} 한 줄 글</span></div>`,
  // ③ 간격 6px(4단위 밖): svg 만 잰다(장식 img·배경 칸은 세로 중심만 잰다)
  `<div class="blk gap-${k}">${ART[k](`a-gap-${k}`, 16, "margin-right:-2px")}<span style="font-size:16px;line-height:24px">gap-${k} 간격 6</span></div>`,
]).flat().join("\n");

// ④ 제목 아래 글 없는 진행 막대(덕질 미션 줄): 그림이 제목+막대 두 줄 묶음 가운데에 있으면 통과, 막대를 무시한 제목 한 줄 기준으로만 맞으면 안 된다.
const BAR_ROW = (name, st) => `<div class="blk ${name}" style="gap:12px">${ART.bg(`a-${name}`, 40, st)}<span class="txt" style="gap:0"><span style="line-height:22px;font-size:16px">${name} 제목</span><span style="display:block;height:18px;padding-top:7px;box-sizing:border-box"><span style="display:block;height:4px;width:120px;background:#f0a"></span></span></span></div>`;
const BAR_ROWS = [BAR_ROW("bar-ctr", ""), BAR_ROW("bar-bad", "align-self:flex-start;margin-top:20px")].join("\n");
// ⑥ 글 묶음 안 그림 자식(svg·장식 img, 높이 30)은 막대 줄이 아니다: 그림 때문에 묶음(0~52)이 넓어지면 제목 한 줄(중심 11)에서 15px 어긋난 아이콘(40, 중심 26)이 묶음 가운데로 통과해 버린다.
const PIC_ROW = (name, pic) => `<div class="blk ${name}" style="gap:12px">${ART.bg(`a-${name}`, 40, "align-self:flex-start;margin-top:6px")}<span class="txt" style="gap:0"><span style="line-height:22px;font-size:16px">${name} 제목</span>${pic}</span></div>`;
const PIC_ROWS = [
  PIC_ROW("pic-svg", `<svg width="120" height="30" viewBox="0 0 120 30" style="display:block"><rect width="120" height="30"/></svg>`),
  PIC_ROW("pic-img", `<img alt="" width="120" height="30" src="${PNG}" style="display:block">`),
].join("\n");

const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font:16px/1.5 sans-serif}
.row{display:flex;align-items:center;margin:8px}
.ok4 svg{margin-right:4px}.ok8 svg{margin-right:8px}.bad6 svg{margin-right:6px}.touch svg{margin-right:0}.mixA svg{margin-right:4px}.mixB svg{margin-right:8px}
.off{align-items:flex-start}.off svg{margin-top:6px;margin-right:4px}
.btn{display:inline-block;height:36px;width:80px;border:0;font-size:14px;padding:0}
.btn44{height:44px;width:80px}
.btn36hit{position:relative;height:36px;width:80px;border:0;font-size:14px;padding:0}
.btn36hit::after{content:"";position:absolute;inset:-4px 0}
.down{display:block;margin-bottom:24px}.btn28down,.btn28short{position:relative;height:28px;width:80px;border:0;font-size:14px;padding:0}.btn28down::after{content:"";position:absolute;inset:0 0 -16px}.btn28short::after{content:"";position:absolute;inset:0 0 -8px}
.clip{width:60px;overflow:hidden;white-space:nowrap;font-size:16px}
.ellipsis{width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:16px}
.clamp{width:120px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:16px}
.stack{position:relative;height:40px}.stack span{position:absolute;left:0;top:0}.stack span+span{top:6px}
.wide{width:600px;height:10px;background:#ccc}
.carousel{position:relative;width:200px}.carousel a{position:relative;display:inline-block;width:100px;height:44px}.carousel button{position:absolute;right:0;top:0;width:44px;height:44px}
.card{padding:16px;border:1px solid #ddd;margin:4px}
.card.odd{padding:12px}
.blk{display:flex;align-items:center;gap:8px;margin:8px}.blk .txt{display:grid;gap:4px;font-size:14px;line-height:20px}
.fixed{position:fixed;bottom:0;left:0;right:0;height:40px;background:#fff}
</style></head><body>
<div class="row ok4" id="ok4">${ICON()}<span>4px 정상</span></div>
<div class="row ok8" id="ok8">${ICON()}<span>8px 정상</span></div>
<div class="row bad6" id="bad6">${ICON()}<span>6px 위반</span></div>
<div class="row touch" id="touch0">${ICON()}<span>붙음</span></div>
<div class="row mixA"><i class="grp">${ICON()}<span>같은 묶음 4</span></i></div>
<div class="row mixB"><i class="grp">${ICON()}<span>같은 묶음 8</span></i></div>
<div class="row off" id="off">${ICON()}<span>세로 어긋남</span></div>
<div style="font-size:17px" id="font17">17px 글자</div>
<div style="font-size:16px" id="font16">16px 글자</div>
<h2 style="font-size:29px" id="hero">제목 h2 29px</h2>
<h2 style="font-size:28px">제목 h2 28px</h2>
<section class="hero"><h1 style="font-size:30px">히어로 h1 30px</h1></section>
<h1 style="font-size:26px">화면 제목 26px</h1>
<h2 style="font-size:18px">구역 제목 18px</h2>
<div style="font-size:32px">숫자 32px</div>
<div><button class="btn" id="b36">36 버튼</button> <button class="btn btn44" id="b44">44 버튼</button> <button class="btn36hit" id="b36hit">늘림 버튼</button></div>
<div class="down"><button class="btn28down" id="b28down">한쪽끝 버튼</button></div><div class="down"><button class="btn28short" id="b28short">한쪽모자람 버튼</button></div>
<p>문장 속 <a href="#x" id="inline">글자 링크</a> 는 면제</p>
<div class="clip" id="clip">이 글자는 잘려서 보이지 않는 긴 글</div>
<div class="ellipsis" id="ell">이 글자는 말줄임으로 줄어드는 긴 글</div>
<div class="clamp" id="clamp">두 줄까지만 보이고 나머지는 줄임표로 접히는 아주 긴 문장이 여기 있습니다 계속 길게 이어집니다 정말로 길게</div>
<div class="stack"><span id="t1">겹치는 글자 하나</span><span id="t2">겹치는 글자 둘</span></div>
<div class="carousel"><a href="#a" id="slide">슬라이드</a><button id="arrow" aria-label="다음">›</button></div>
<div class="card" data-fan-surface-card data-tone="plain" data-appearance="list">카드</div>
<div class="card" data-fan-surface-card data-tone="plain" data-appearance="list">카드</div>
<div class="card odd" data-fan-surface-card data-tone="plain" data-appearance="list" id="oddcard">카드(안쪽 12)</div>
<div class="wide" id="over"></div>
<details><summary>닫힌 질문 하나</summary><p id="faqclosed">닫힌 답 글자 하나</p></details>
<details><summary>닫힌 질문 둘</summary><p>닫힌 답 글자 둘</p></details>
<details open><summary>열린 질문</summary><p style="font-size:17px">열린 답 17px 글자</p></details>
<div class="card" data-fan-surface-card data-tone="rp" data-appearance="list">행 밖 카드</div>
<div data-rank-panel="fans"><div class="card odd" data-fan-surface-card data-tone="rp" data-appearance="list">행 펼침 안 카드</div></div>
<!-- 같은 역할 부품 비교의 예외 영역(spec.mjs roleMismatchExempt)과 그 밖의 제외 규칙 -->
<div><button data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_sm" style="padding:8px 12px;height:44px;border:0">보통 sm 하나</button> <button data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_sm" style="padding:8px 12px;height:44px;border:0">보통 sm 둘</button></div>
<div data-analytics-consent-bar><button data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_sm" style="padding:8px 4px;height:44px;border:0">동의 바 거부</button> <button data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_sm" style="padding:8px 4px;height:44px;border:0">동의 바 허용</button></div>
<div data-shorts-viewer><button data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_sm" style="padding:4px;height:44px;width:44px;border:0;border-radius:22px">숏폼 좋아요</button></div>
<div><button data-fan-action class="kT9xQ2_action kT9xQ2_primary" style="padding:8px 16px;height:44px;border:0">주 버튼 하나</button> <button data-fan-action class="kT9xQ2_action kT9xQ2_primary" style="padding:8px 24px;height:44px;border:0">주 버튼 둘</button></div>
<div><a href="#l1" data-fan-action class="kT9xQ2_action kT9xQ2_text" style="font-size:14px;font-weight:700;display:inline-block;height:44px">글자 링크 하나</a> <a href="#l2" data-fan-action class="kT9xQ2_action kT9xQ2_text" style="font-size:14px;font-weight:700;display:inline-block;height:44px">글자 링크 둘</a>
<a href="#l3" data-fan-action class="kT9xQ2_action kT9xQ2_text" style="font-size:16px;font-weight:400;display:inline-block;height:44px"><div>카드처럼 쓴 text 상자</div></a></div>
<div><details data-fan-action class="kT9xQ2_action kT9xQ2_text" style="font-size:14px;font-weight:700;height:44px"><summary style="display:inline">닫힌 글자 변형 하나</summary></details> <details data-fan-action class="kT9xQ2_action kT9xQ2_text" style="font-size:12px;font-weight:700;height:44px"><summary style="display:inline">닫힌 글자 변형 둘</summary></details></div>
<div><button data-fan-action class="fan-action-module__7c4_9W__action fan-action-module__7c4_9W__text" style="font-size:14px;font-weight:700;height:44px;border:0">개발 서버 글자 버튼 하나</button> <button data-fan-action class="fan-action-module__7c4_9W__action fan-action-module__7c4_9W__text" style="font-size:14px;font-weight:700;height:44px;border:0">개발 서버 글자 버튼 둘</button> <button data-fan-action class="fan-action-module__7c4_9W__action fan-action-module__7c4_9W__text" style="font-size:16px;font-weight:400;height:60px;border:0"><span style="display:flex">개발 서버 카드처럼 쓴 text 상자</span></button></div>
<section aria-labelledby="live-heading"><div data-fan-section-header="editorial" style="margin-bottom:8px;min-height:44px"><h2 id="live-heading">홈 배너 머리</h2><a href="#ev" data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_lg" style="font-size:15px;font-weight:700;display:inline-block;height:44px">머리 안 버튼</a></div></section><div data-fan-section-header="editorial" style="margin-bottom:12px;min-height:44px"><h2>갤러리 머리</h2><a href="#g" style="display:inline-block;height:44px">전체 보기</a></div>
<div data-fan-print="ticket" aria-hidden="true"><span style="font-size:5.2px">소품 도장 글자</span></div>
<main data-display-art><h1 style="font-size:64px">홍보 랜딩 제목 64px</h1></main>
<div data-fan-section-header="personal" style="height:22px">머리 하나 22</div><div data-fan-section-header="personal" style="height:44px"><a href="#h" style="display:block;height:44px">행동이 든 머리 44</a></div>
<div data-fan-section-header="rowplain" style="height:22px">평범 머리 22</div><div data-fan-section-header="rowplain" style="height:30px">평범 머리 30</div>
<div><a href="#n1" data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_lg" style="font-size:14px;font-weight:700;display:inline-block;height:44px">탭 하나</a> <a href="#n2" data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_lg" style="font-size:14px;font-weight:700;display:inline-block;height:44px">탭 둘</a> <a href="#n3" aria-current="page" data-fan-action class="kT9xQ2_action kT9xQ2_neutral kT9xQ2_lg" style="font-size:14px;font-weight:800;display:inline-block;height:44px">탭 지금</a></div>
<div class="row" id="chipgap"><span class="chipx" style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;background:#fdf0f7;margin-right:8px">${ICON()}</span><span>칩 안 아이콘 칩 옆 8</span></div>
<div class="row" id="slotgap"><span class="slotx" style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-right:7px"><svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/></svg></span><span>투명 칸 안 아이콘 보이는 간격 11</span></div>
${ALIGN_ROWS}
${BAR_ROWS}
${PIC_ROWS}
<div class="fixed">고정 바</div>
</body></html>`;

const checks = [];
const expect = (name, cond, extra = "") => checks.push({ name, ok: !!cond, extra });

const browser = await chromium.launch({ executablePath: findHeadlessShell() });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.setContent(HTML);
await page.addScriptTag({ content: MEASURE });
const found = await page.evaluate((o) => window.__specAudit.run(o), SPEC);
found.push(...(await page.evaluate((o) => window.__specAudit.touchTargets(o), SPEC)));
const has = (rule, re) => found.some((f) => f.rule === rule && re.test(`${f.summary} ${f.detail}`));
const hasNot = (rule, re) => !has(rule, re);

expect("글자 17px 는 위계 밖으로 잡힌다", has("font-size", /17px/));
expect("글자 16px 는 잡지 않는다", hasNot("font-size", /(^|[^0-9.])16px/));
expect("h2 29px·h2 28px·히어로 h1 30px 는 제목이어도 위계 밖으로 잡는다", has("font-size", /29px/) && has("font-size", /28px/) && has("font-size", /30px/));
expect("h1 26px·h2 18px·숫자 32px 는 위계 값이라 잡지 않는다", hasNot("font-size", /(^|[^0-9.])(26|18|32)px/));
expect("아이콘 간격 6px 는 4px 단위 밖으로 잡힌다", has("icon-gap", /6px/));
expect("아이콘이 글자에 붙으면(0px) 잡힌다", has("icon-gap", /붙음/));
expect("4px·8px 간격은 잡지 않는다", hasNot("icon-gap", /(^|[^0-9.])(4|8)px \(/));
expect("같은 컴포넌트에서 4px·8px 가 섞이면 잡힌다", found.some((f) => f.rule === "icon-gap-mixed"));
expect("아이콘-글자 세로 중심이 2px 이상 어긋나면 잡힌다", found.some((f) => f.rule === "icon-align"));
expect("36×80 버튼은 누르는 영역 미달로 잡힌다", has("touch-target", /36 버튼/));
expect("44 버튼은 잡지 않는다", hasNot("touch-target", /44 버튼/));
expect("::after 로 44 까지 늘린 36 버튼은 잡지 않는다", hasNot("touch-target", /늘림 버튼/));
expect("아래로만 44 까지 늘린 28 버튼은 잡지 않는다", hasNot("touch-target", /한쪽끝 버튼/));
expect("아래로 36 까지만 늘린 28 버튼은 잡는다", has("touch-target", /한쪽모자람 버튼/));
expect("문장 속 글자 링크는 잡지 않는다", hasNot("touch-target", /글자 링크/));
expect("잘린 글자(overflow hidden, 말줄임 아님)는 잡힌다", has("text-clipped", /이 글자는 잘려서/));
expect("말줄임·line-clamp 는 잡지 않는다", hasNot("text-clipped", /말줄임으로|두 줄까지만/));
expect("글자끼리 겹치면 잡힌다", has("overlap-text", /겹치는 글자/));
expect("캐러셀 화살표(absolute)는 겹침으로 잡지 않는다", hasNot("overlap-ui", /슬라이드|다음/));
expect("고정 바는 겹침 대상이 아니다", hasNot("overlap-text", /고정 바/));
expect("페이지 가로 넘침(600px 상자)이 잡힌다", found.some((f) => f.rule === "h-overflow"));
expect("같은 카드인데 안쪽 여백이 다르면 잡힌다", has("role-mismatch", /card.*padding/));
expect("닫힌 <details> 의 답 글자는 다음 질문과 겹침으로 잡지 않는다", hasNot("overlap-text", /닫힌/));
expect("열린 <details> 의 글자는 그대로 잰다", has("font-size", /17px/) && has("font-size", /열린 답 17px/));
expect("랭킹 행 펼침 안 부품은 같은 역할 비교에서 뺀다", hasNot("role-mismatch", /rp\|list/));
expect("방문 통계 동의 바 안 버튼(안쪽 여백 4)은 같은 역할 비교에서 뺀다", hasNot("role-mismatch", /neutral\.sm\)의 padding-x/));
expect("숏폼 뷰어 안 원형 버튼은 같은 역할 비교에서 뺀다", hasNot("role-mismatch", /neutral\.sm\)의 (height|radius|padding-y)/));
expect("예외 영역 밖에서 안쪽 여백이 다른 같은 변형 버튼은 그대로 잡힌다", has("role-mismatch", /primary\)의 padding-x/));
expect("text 변형을 카드 상자(안에 블록)로 쓴 것은 글자 링크 비교에서 뺀다", hasNot("role-mismatch", /A\|action\.text\)의 font-(size|weight)/));
expect("닫힌 <details> 요소 자신(글자 변형 FanAction)은 숨은 내용이 아니라 그대로 같은 역할 비교에 든다", has("role-mismatch", /DETAILS\|action\.text\)의 font-size/));
expect("개발 서버 클래스 이름(`모듈-module__해시__이름`)도 해시를 떼고, 카드처럼 쓴 text 상자는 비교에서 뺀다", hasNot("role-mismatch", /BUTTON\|action\.text\)의 font-(size|weight)/) && !found.some((f) => /module__/.test(f.summary)));
expect("홈 배너 머리(아래 8, 승인 예외) 자신의 아래 여백은 다른 구역 머리(12)와 비교하지 않는다", hasNot("role-mismatch", /section-header\(editorial\+행동\)의 margin-b/));
expect("홈 배너 머리 안의 버튼은 예외가 아니라 그대로 비교한다(글자 15 대 14)", has("role-mismatch", /neutral\)의 font-size|lg\.neutral\)의 font-size|neutral\.lg\)의 font-size/));
expect("FanPrint 소품 안 글자는 위계 검사에서 뺀다", hasNot("font-size", /5\.2px/));
expect("홍보 랜딩 본문(data-display-art) 글자는 위계 검사에서 뺀다", hasNot("font-size", /64px/));
expect("행동이 든 구역 머리의 높이(44)는 행동 없는 머리(22)와 비교하지 않는다", hasNot("role-mismatch", /section-header\(personal\)의 height/));
expect("같은 구성의 구역 머리 높이가 다르면 잡힌다", has("role-mismatch", /section-header\(rowplain\)의 height/));
expect("aria-current 항목의 굵기(800)는 같은 줄 항목(700)과 비교하지 않는다", hasNot("role-mismatch", /neutral\.lg\)의 font-weight/));
expect("칩(배경 있는 원) 안 아이콘은 칩 가장자리에서 재서(8px) 잡지 않는다", hasNot("icon-gap", /span\.chipx/));
expect("투명한 칸 안 아이콘은 그림 가장자리에서 재서 보이는 간격(11px)이 잡힌다", has("icon-gap", /span\.slotx/));
const align = (name) => has("icon-align", new RegExp(`blk\\.${name}`));
const gap6 = (name) => has("icon-gap", new RegExp(`blk\\.${name}`));
expect("① 두 줄 묶음(번호+제목) 가운데에 맞춘 그림은 svg·img·배경 칸 모두 통과한다", ["svg", "img", "bg"].every((k) => !align(`ctr-${k}`)));
expect("첫 줄에 맞춘 그림도 svg·img·배경 칸 모두 통과한다", ["svg", "img", "bg"].every((k) => !align(`top-${k}`)));
expect("여러 줄인데 첫 줄·묶음 가운데 어느 쪽에도 안 맞는 그림은 svg·img·배경 칸 모두 잡힌다", ["svg", "img", "bg"].every((k) => align(`bad-${k}`)));
expect("② 한 줄 글 옆에서 3px 어긋난 그림은 svg·img·배경 칸 모두 잡힌다(한 줄 기존 검출 유지)", ["svg", "img", "bg"].every((k) => found.some((f) => f.rule === "icon-align" && new RegExp(`blk\\.one-${k}`).test(f.detail) && f.value === 3)));
expect("③ 간격 6px: svg 는 icon-gap 으로 잡고, 장식 img·배경 칸은 간격을 재지 않는다(세로 중심만 잼, 간격 확대는 따로 판단)", gap6("gap-svg") && !gap6("gap-img") && !gap6("gap-bg"));
expect("여러 줄 글 옆 위반 요약에는 '여러 줄'이 적힌다", found.some((f) => f.rule === "icon-align" && /여러 줄/.test(f.summary)));
expect("④ 제목 아래 글 없는 막대까지 한 묶음으로 보고 묶음 가운데에 둔 그림은 통과한다", !align("bar-ctr"));
expect("④ 막대가 있어도 묶음 어느 쪽에도 안 맞는 그림은 그대로 잡는다", align("bar-bad"));
expect("⑥ 글 묶음 안 그림 자식(svg·장식 img)은 묶음에 넣지 않아, 제목 한 줄에서 어긋난 아이콘을 잡는다", align("pic-svg") && align("pic-img"));

// ⑤ 가려진 요소: 화면 전체를 덮는 고정 층 아래(숏폼 뷰어·전체 화면 안내)는 잰 대상이 아니고, 화면 가운데를 가린 작은 고정 줄 아래는 계속 잡는다.
const coverPage = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await coverPage.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font:16px/1.5 sans-serif}.small{height:36px;width:80px;border:0;padding:0;display:block;margin:20px}
.full{position:fixed;inset:0;background:#fff}.bar{position:fixed;left:0;right:0;top:372px;height:100px;background:#fff}
</style></head><body>
<button class="small">가려진 버튼</button>
<div style="height:1200px"></div>
<div class="full" id="full"></div><div class="bar" id="bar" hidden>가운데 줄</div>
</body></html>`);
await coverPage.addScriptTag({ content: MEASURE });
const coverFound = await coverPage.evaluate((o) => window.__specAudit.touchTargets(o), SPEC);
expect("화면 전체를 덮는 고정 층 아래 버튼은 누르는 영역 미달로 잡지 않는다", !coverFound.some((f) => /가려진 버튼/.test(f.detail)));
await coverPage.evaluate(() => { document.getElementById("full").hidden = true; document.getElementById("full").style.display = "none"; document.getElementById("bar").hidden = false; });
const barFound = await coverPage.evaluate((o) => window.__specAudit.touchTargets(o), SPEC);
expect("화면 가운데를 가린 작은 고정 줄 아래 버튼은 계속 잡는다", barFound.some((f) => /가려진 버튼/.test(f.detail)));
// ⑦ 같은 층 안 가려짐: 버튼이 전체 화면 고정 층(숏폼 뷰어) 안에 있고, 같은 층 안의 다른 덮개(캡션 덮개)가 버튼을 덮으면 진짜 누를 수 없는 것이라 잡는다.
await coverPage.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font:16px/1.5 sans-serif}
.viewer{position:fixed;inset:0;background:#000}.inner{height:36px;width:80px;border:0;padding:0;position:absolute;left:20px;top:400px}
.shade{position:absolute;left:0;right:0;top:380px;height:120px;background:rgba(0,0,0,.6)}
</style></head><body>
<div class="viewer" data-shorts-viewer><button class="inner">뷰어 안 버튼</button><div class="shade"></div></div>
</body></html>`);
await coverPage.addScriptTag({ content: MEASURE });
const sameLayerFound = await coverPage.evaluate((o) => window.__specAudit.touchTargets(o), SPEC);
expect("⑦ 전체 화면 고정 층 안 버튼이 같은 층 안 덮개에 가려지면 누르는 영역 미달로 잡는다", sameLayerFound.some((f) => /뷰어 안 버튼/.test(f.detail)));
const ok = checks.every((c) => c.ok);
for (const c of checks) console.log(`${c.ok ? "통과" : "실패"} — ${c.name}${c.ok ? "" : ` ${c.extra}`}`);
if (!ok) console.log(JSON.stringify(found.map((f) => `${f.rule}: ${f.summary} [${f.detail}]`), null, 1));
await browser.close();
console.log(`self-test: ${checks.filter((c) => c.ok).length}/${checks.length} 통과`);
process.exit(ok ? 0 : 1);
