import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 팬페이지 머리 390 배치(제보 196777): 사진 한 변 = 사진 옆 정보 묶음의 높이. 줄 높이는 CSS 값에서 읽어 합산한다.
 * 이름 줄 = 글자 크기(24, 제보 197329) × 줄 높이, SNS 줄 = 로고 24(--header-sns-row), 수치 줄 = --header-row, 버튼 줄 = 버튼 28, 줄 사이 = --space-1.
 */
const css = readFileSync("components/fan-ui/fan-page-header.module.css", "utf8");
const globals = readFileSync("app/globals.css", "utf8");
const token = (name: string) => Number(new RegExp(`${name}:\\s*([0-9.]+)(?:px)?\\s*;`).exec(globals)?.[1]);
const header = (width: "390" | "768") => {
  const base = /\.header\s*\{([^}]*)\}/.exec(css)![1];
  const wide = /@media \(min-width: 48rem\)\s*\{[^}]*\.header\s*\{([^}]*)\}/.exec(css)![1];
  const pick = (name: string) => Number(new RegExp(`${name}:\\s*(\\d+)px`).exec(width === "768" ? wide.includes(name) ? wide : base : base)![1]);
  return { photo: pick("--fan-header-photo"), row: pick("--header-row") };
};
const BUTTON = 28;

describe("FanPageHeader photo and text column heights", () => {
  for (const width of ["390", "768"] as const) {
    it(`${width}: the four rows end on the photo's bottom line, never below it`, () => {
      const { photo, row } = header(width);
      const name = token("--fan-number-size") * token("--fan-heading-leading");
      const gap = token("--space-1");
      const sns = token("--space-6");
      const rows = name + sns + row + BUTTON;
      const content = rows + gap * 3;
      expect(content).toBeLessThanOrEqual(photo);
      // 남는 높이가 사진의 한 줄(4px 격자 하나) 안이라 사진 아랫선과 버튼 줄 아랫선이 눈으로 같다.
      expect(photo - content).toBeLessThan(gap * 4 + 1);
    });
  }
  it("draws the SNS logos at 24 inside a 44 tap target and keeps the photo-to-intro gap at 16 (제보 197329)", () => {
    expect(css).toMatch(/--header-sns-row:\s*var\(--space-6\)/);
    expect(css).toMatch(/\.links img\s*\{[^}]*width:\s*var\(--header-sns-row\);\s*height:\s*var\(--header-sns-row\)/);
    expect(css).toMatch(/\.links a\s*\{[^}]*width:\s*44px;\s*height:\s*44px/);
    expect(css).toMatch(/\.identity\s*\{[^}]*row-gap:\s*var\(--space-4\)/);
  });
  it("keeps the body at least as tall as the photo and the buttons pinned to its bottom", () => {
    expect(css).toMatch(/\.body\s*\{[^}]*min-height:\s*var\(--fan-header-photo\)/);
    expect(css).toMatch(/\.actions\s*\{[^}]*margin-top:\s*auto/);
  });
  it("sizes the fan count above the other stats and the buttons (name 24 > count 16 > rest 13)", () => {
    expect(css).toMatch(/\.name\s*\{[^}]*font-size:\s*var\(--fan-number-size\)/);
    expect(css).toMatch(/\.stats \[data-fan-count\]\s*\{[^}]*font-size:\s*var\(--fan-body-size\)/);
    expect(token("--fan-number-size")).toBeLessThan(token("--fan-h1-size"));
    expect(token("--fan-number-size")).toBeGreaterThan(token("--fan-body-size"));
    expect(token("--fan-body-size")).toBeGreaterThan(token("--fan-metadata-size"));
  });
  it("stacks the SNS, fan count and action pill tap targets without one taking another's taps on creator fan pages (FB-1210 R6)", () => {
    const fan = '\\[data-fan-page-header="fan"\\]';
    const any = '\\[data-fan-page-header\\]';
    // 팬 수 링크의 넓힌 영역은 위 6·아래 18(글자 20과 합쳐 44). 알약 윗선까지 혼자 받는 높이는 390에서 6+20+4=30, 768 이상에서 6+20+2+4=32다.
    expect(css).toMatch(new RegExp(`${fan} \\.stats a\\[data-fan-count\\]::after\\s*\\{\\s*inset-block:\\s*calc\\(var\\(--space-3\\) / -2\\) calc\\(var\\(--space-3\\) \\* -1\\.5\\)`));
    expect(token("--space-3") / 2 + 20 + token("--space-3") * 1.5).toBe(44);
    // 알약의 넓힌 영역은 알약 윗선에서 시작해 아래로만 둔다(테두리 안쪽 기준 16 + 1, 알약 28과 합쳐 44). 알약이 두 줄이면 줄 사이 16. 브랜드·모임 머리도 같다(FB-1210 R7).
    expect(css).toMatch(new RegExp(`${any} \\.actions > :is\\(a, button, \\[data-fan-star\\]\\)::after, \\.header${any} \\.actions > \\* > :is\\(a, button\\)::after\\s*\\{\\s*inset-block:\\s*0 calc\\(-1 \\* var\\(--space-4\\) - var\\(--space-1\\) / 4\\)`));
    expect(28 - 1 + token("--space-4") + token("--space-1") / 4).toBe(44);
    expect(css).toMatch(new RegExp(`${any} \\.actions\\s*\\{\\s*row-gap:\\s*var\\(--space-4\\)`));
    // SNS 줄: 줄 높이는 36(768 이상)·28(390, FB-1212)이고 남는 높이를 받지 않는다(줄 상자는 공통 여백 -12씩이라 60·52). 링크(44)는 줄 상자 아랫선에서 12·14 올리고, 로고는 안쪽 위 여백 8·20으로 줄 가운데.
    expect(css).toMatch(new RegExp(`${fan} \\.links\\s*\\{\\s*flex:\\s*none;\\s*align-items:\\s*flex-end;\\s*align-content:\\s*flex-end;\\s*min-height:\\s*calc\\(var\\(--fan-sns-row\\) \\+ var\\(--min-target\\) - var\\(--header-sns-row\\)\\)`));
    expect(css).toMatch(new RegExp(`${fan} \\.links a\\s*\\{\\s*top:\\s*calc\\(-1 \\* var\\(--space-3\\)\\);\\s*padding-top:\\s*var\\(--space-2\\)`));
    const narrow = /@media \(width < 48rem\)\s*\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(css).toMatch(new RegExp(`${fan}\\s*\\{\\s*--fan-sns-row:\\s*calc\\(var\\(--space-8\\) \\+ var\\(--space-1\\)\\)`));
    expect(narrow).toMatch(new RegExp(`${fan}\\s*\\{\\s*--fan-sns-row:\\s*var\\(--space-7\\)`));
    expect(narrow).toMatch(new RegExp(`${fan} \\.links a\\s*\\{\\s*top:\\s*calc\\(var\\(--space-7\\) / -2\\);\\s*padding-top:\\s*var\\(--space-5\\)`));
    // 로고(20)는 줄 가운데: 링크 윗선에서 로고 가운데까지 = 안쪽 위 여백 + (44 - 여백) / 2 = 올린 값 + 줄 높이 / 2.
    expect(token("--space-5") + (44 - token("--space-5")) / 2).toBe(token("--space-7") / 2 + token("--space-7") / 2 + 4);
    expect(token("--space-2") + (44 - token("--space-2")) / 2).toBe(token("--space-3") + (token("--space-8") + token("--space-1")) / 2 - 4);
    // 누름 영역 아랫선 = 줄 아랫선(390은 2 위): 줄 상자 아래 여백 12 - 올린 값.
    expect(12 - token("--space-3")).toBe(0);
    expect(12 - token("--space-7") / 2).toBe(-2);
    // ⋯ 메뉴는 SNS 누름 영역보다 위에 남고, 메뉴 칸의 빈 귀퉁이는 누름을 가로채지 않는다.
    expect(css).toMatch(new RegExp(`${fan} \\.menu\\s*\\{\\s*z-index:\\s*1;\\s*pointer-events:\\s*none`));
    expect(css).toMatch(new RegExp(`${fan} \\.menu > \\*\\s*\\{\\s*pointer-events:\\s*auto`));
  });
  it("puts every SNS link above the text rows around it and keeps the menu, SNS and fan count tap targets apart (FB-1210 R7)", () => {
    const fan = '\\[data-fan-page-header="fan"\\]';
    const rest = ':not\\(\\[data-fan-page-header="fan"\\]\\)';
    // SNS 링크는 이름 줄·수치 줄보다 위 층이라 44 상자 전부를 링크가 받는다(모든 머리).
    expect(css).toMatch(/\.links a\s*\{\s*position:\s*relative;\s*z-index:\s*1;[^}]*width:\s*44px;\s*height:\s*44px/);
    // 브랜드·모임 머리: SNS 상자는 6 올려 수치 줄 윗선에서 끝난다. 줄 여백 -10 + 줄 사이 4 = 수치 줄로 6 들어가던 것을 올린 값이고, 안쪽 위 여백 12 로 로고(24)는 제자리다.
    expect(css).toMatch(new RegExp(`\\.header${rest} \\.links a\\s*\\{\\s*top:\\s*calc\\(var\\(--space-3\\) / -2\\);\\s*padding-top:\\s*var\\(--space-3\\)`));
    expect((44 - token("--space-6")) / 2 - token("--space-1")).toBe(token("--space-3") / 2);
    // 로그인한 멤버에게 링크가 되는 `팬 N`: 넓힌 영역은 글자 윗선에서 시작해 아래로 24(글자 20과 합쳐 44).
    expect(css).toMatch(new RegExp(`\\.header${rest} \\.stats a\\[data-fan-count\\]::after\\s*\\{\\s*inset-block:\\s*0 calc\\(-1 \\* var\\(--space-6\\)\\)`));
    expect(20 + token("--space-6")).toBe(44);
    // 사람 팬페이지 768 이상: 메뉴 단추(44)는 이름 줄(24) 아랫선에서 끝나고(위로 20), ⋯ 와 눌림·초점 표시는 이름 줄 가운데에 남는다.
    const wide = css.slice(css.lastIndexOf("@media (min-width: 48rem) {"));
    expect(wide).toMatch(new RegExp(`${fan} \\.menu\\s*\\{\\s*position:\\s*relative;\\s*align-self:\\s*flex-end;\\s*margin-block:\\s*calc\\(var\\(--header-row\\) - var\\(--min-target\\)\\) 0`));
    expect(wide).toMatch(new RegExp(`${fan} \\.menu > button\\s*\\{\\s*position:\\s*relative;\\s*padding-top:\\s*calc\\(var\\(--min-target\\) - var\\(--header-row\\)\\);\\s*background:\\s*transparent`));
    expect(wide).toMatch(new RegExp(`${fan} \\.menu > button::before\\s*\\{[^}]*inset-block:\\s*calc\\(\\(var\\(--min-target\\) - var\\(--header-row\\)\\) / 2\\) calc\\(\\(var\\(--header-row\\) - var\\(--min-target\\)\\) / 2\\);[^}]*pointer-events:\\s*none`));
    expect(wide).toMatch(new RegExp(`${fan} \\.menu > button:focus-visible::before\\s*\\{[^}]*outline-color:\\s*inherit;\\s*outline-offset:\\s*inherit`));
  });
  it("leaves the menu's width free at the end of the SNS row and wraps the links that do not fit, on every header kind (FB-1210 R8)", () => {
    const fan = '\\[data-fan-page-header="fan"\\]';
    const rest = ':not\\(\\[data-fan-page-header="fan"\\]\\)';
    // ⋯ 메뉴가 있으면 SNS 줄 끝을 메뉴 폭(44)만큼 비운다. 변수 하나를 모든 머리가 같이 쓴다.
    expect(css).toMatch(/\.header:has\(\.menu\)\s*\{\s*--header-menu-space:\s*var\(--min-target\)/);
    expect(css).toMatch(/\.links\s*\{[^}]*flex-wrap:\s*wrap;[^}]*row-gap:\s*var\(--space-1\);[^}]*margin:\s*calc\([^;]*\) var\(--header-menu-space\) calc\(/);
    expect(css).toMatch(/\.header\s*\{[^}]*--header-menu-space:\s*0px/);
    expect(token("--min-target")).toBe(44);
    // 링크 개수를 자르거나 숨기는 규칙은 없다.
    expect(css).not.toMatch(/\.links a:nth-child/);
    // 768 이상 브랜드·모임·취미: 메뉴는 이름 줄 오른쪽 끝(SNS 줄의 빈 끝 위)이다. 사람 팬페이지는 이름 바로 뒤 그대로다(메뉴가 SNS 누름 영역 위에서 끝난다).
    const wide = /@media \(min-width: 48rem\)\s*\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(wide).toMatch(new RegExp(`\\.header${rest} \\.menu\\s*\\{\\s*margin-inline-start:\\s*auto`));
    // 사람 팬페이지: 줄의 위 여백 = 최소 높이 - 44. 링크가 여러 줄이 되어도 첫 줄은 한 줄일 때와 같은 자리다.
    expect(css).toMatch(new RegExp(`${fan} \\.links\\s*\\{[^}]*min-height:\\s*calc\\(var\\(--fan-sns-row\\) \\+ var\\(--min-target\\) - var\\(--header-sns-row\\)\\);\\s*padding-top:\\s*calc\\(var\\(--fan-sns-row\\) - var\\(--header-sns-row\\)\\)`));
    const narrow = /@media \(width < 48rem\)\s*\{([\s\S]*?)\n\}/.exec(css)![1];
  });
  it("keeps the person fan page SNS row from taking the spare height, so the action row ends on the photo's bottom edge (FB-1212)", () => {
    const fan = '\\[data-fan-page-header="fan"\\]';
    // 이름 24 + SNS 28(390)·36(768 이상) + 수치 20·24 + 알약 28 + 줄 사이 4 × 3 은 사진(116·128)보다 낮고, 남는 높이는 수치 줄과 알약 줄 사이로 간다(알약 줄은 margin-top:auto).
    expect(css).toMatch(new RegExp(`${fan} \\.links\\s*\\{\\s*flex:\\s*none;`));
    expect(24 + token("--space-7") + 20 + 28 + token("--space-1") * 3).toBeLessThanOrEqual(116);
    expect(116 - (24 + token("--space-7") + 20 + 28 + token("--space-1") * 3)).toBeLessThanOrEqual(token("--space-1"));
    expect(24 + token("--space-8") + token("--space-1") + 24 + 28 + token("--space-1") * 3).toBeLessThanOrEqual(128);
    expect(128 - (24 + token("--space-8") + token("--space-1") + 24 + 28 + token("--space-1") * 3)).toBeLessThanOrEqual(token("--space-1"));
  });
  it("stretches only the person fan page photo downwards when the info column is taller than the square, so both columns still end together (FB-1212 R2)", () => {
    const fan = '\\[data-fan-page-header="fan"\\]';
    // 사진은 정사각형(--fan-header-photo)이 바닥이고, 오른쪽 묶음이 더 길어지면 칸 높이를 따라 세로만 늘어난다. 사진 칸은 같은 폭이다.
    expect(css).toMatch(new RegExp(`${fan} \\.image\\s*\\{\\s*align-self:\\s*stretch;\\s*height:\\s*auto;\\s*min-height:\\s*var\\(--fan-header-photo\\)`));
    expect(css).toMatch(new RegExp(`${fan} \\.image \\[data-creator-avatar\\]\\s*\\{\\s*display:\\s*flex;\\s*width:\\s*100%;\\s*height:\\s*100%;\\s*min-height:\\s*var\\(--fan-header-photo\\)`));
    // 브랜드·모임·취미 머리의 사진 규칙은 건드리지 않는다.
    expect(css).not.toMatch(/\[data-fan-page-header="brand"\] \.image\s*\{[^}]*stretch/);
    expect(css).not.toMatch(/\.header:not\(\[data-fan-page-header="fan"\]\) \.image/);
  });
  it("fills the 128px photo with the four brand header rows from 768px so the action row ends on the photo's bottom edge (FB-1210 R8 merge R2)", () => {
    const brand = '\\[data-fan-page-header="brand"\\]';
    const wide = /@media \(min-width: 48rem\)\s*\{\s*\.header\[data-fan-page-header="brand"\] \.links([\s\S]*?)\n\}/.exec(css)![0];
    // SNS 줄은 위아래 2씩 줄여 40, ⋯ 메뉴 단추(44)는 위아래 -10 으로 이름 줄(24)을 늘리지 않는다.
    expect(wide).toMatch(new RegExp(`${brand} \\.links\\s*\\{\\s*margin-block:\\s*calc\\(var\\(--space-1\\) / -2\\)`));
    expect(wide).toMatch(new RegExp(`${brand} \\.menu\\s*\\{\\s*margin-block:\\s*calc\\(\\(var\\(--header-row\\) - var\\(--min-target\\)\\) / 2\\)`));
    // 이름 24 + SNS 40 + 수치 24 + 알약 28 + 줄 사이 4 × 3 = 사진 128.
    const { photo, row } = header("768");
    const sns = token("--min-target") - token("--space-1");
    expect(row + sns + row + 28 + token("--space-1") * 3).toBe(photo);
    expect(row + (row - token("--min-target"))).toBe(4);
  });
});
