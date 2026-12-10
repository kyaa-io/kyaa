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
    // 팬 수 링크의 넓힌 영역은 위 6·아래 18(글자 20과 합쳐 44). 알약 윗선까지 혼자 받는 높이는 390에서 6+20+4=30, 768 이상에서 6+20+2+4=32다.
    expect(css).toMatch(new RegExp(`${fan} \\.stats a\\[data-fan-count\\]::after\\s*\\{\\s*inset-block:\\s*calc\\(var\\(--space-3\\) / -2\\) calc\\(var\\(--space-3\\) \\* -1\\.5\\)`));
    expect(token("--space-3") / 2 + 20 + token("--space-3") * 1.5).toBe(44);
    // 알약의 넓힌 영역은 알약 윗선에서 시작해 아래로만 둔다(테두리 안쪽 기준 16 + 1, 알약 28과 합쳐 44). 알약이 두 줄이면 줄 사이 16.
    expect(css).toMatch(new RegExp(`${fan} \\.actions > :is\\(a, button\\)::after, \\.header${fan} \\.actions > \\* > :is\\(a, button\\)::after\\s*\\{\\s*inset-block:\\s*0 calc\\(-1 \\* var\\(--space-4\\) - var\\(--space-1\\) / 4\\)`));
    expect(28 - 1 + token("--space-4") + token("--space-1") / 4).toBe(44);
    expect(css).toMatch(new RegExp(`${fan} \\.actions\\s*\\{\\s*row-gap:\\s*var\\(--space-4\\)`));
    // SNS 줄: 줄 높이는 40(768 이상)·32(390)부터(줄 상자는 공통 여백 -12씩이라 64·56). 링크(44)는 줄 상자 아랫선에서 12·14 올리고, 로고는 안쪽 위 여백 4·16으로 줄 가운데.
    expect(css).toMatch(new RegExp(`${fan} \\.links\\s*\\{\\s*flex:\\s*1 0 auto;\\s*align-items:\\s*flex-end;\\s*align-content:\\s*flex-end;\\s*min-height:\\s*calc\\(var\\(--space-10\\) \\+ var\\(--min-target\\) - var\\(--header-sns-row\\)\\)`));
    expect(css).toMatch(new RegExp(`${fan} \\.links a\\s*\\{\\s*position:\\s*relative;\\s*top:\\s*calc\\(-1 \\* var\\(--space-3\\)\\);\\s*padding-top:\\s*var\\(--space-1\\)`));
    const narrow = /@media \(width < 48rem\)\s*\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(narrow).toMatch(new RegExp(`${fan} \\.links\\s*\\{\\s*min-height:\\s*calc\\(var\\(--space-8\\) \\+ var\\(--min-target\\) - var\\(--header-sns-row\\)\\)`));
    expect(narrow).toMatch(new RegExp(`${fan} \\.links a\\s*\\{\\s*top:\\s*calc\\(var\\(--space-7\\) / -2\\);\\s*padding-top:\\s*var\\(--space-4\\)`));
    // 누름 영역 아랫선 = 줄 아랫선(390은 2 위): 줄 상자 아래 여백 12 - 올린 값.
    expect(12 - token("--space-3")).toBe(0);
    expect(12 - token("--space-7") / 2).toBe(-2);
    // ⋯ 메뉴는 SNS 누름 영역보다 위에 남고, 메뉴 칸의 빈 귀퉁이는 누름을 가로채지 않는다.
    expect(css).toMatch(new RegExp(`${fan} \\.menu\\s*\\{\\s*z-index:\\s*1;\\s*pointer-events:\\s*none`));
    expect(css).toMatch(new RegExp(`${fan} \\.menu > \\*\\s*\\{\\s*pointer-events:\\s*auto`));
  });
});
