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
  it("keeps the SNS tap targets and the fan count tap target apart on creator fan pages (FB-1210 R5)", () => {
    // 팬 수 링크의 넓힌 영역은 위 4·아래 20(높이 44)이라 SNS 링크 아랫선에서 시작한다.
    expect(css).toMatch(/\[data-fan-page-header="fan"\] \.stats a\[data-fan-count\]::after\s*\{\s*inset-block:\s*calc\(-1 \* var\(--space-1\)\) calc\(-1 \* var\(--space-5\)\)/);
    expect(token("--space-1") + 20 + token("--space-5")).toBe(44);
    // 390: SNS 누름 영역을 8 올리고(아래 여백 12) 로고는 줄 가운데에 둔다(위 안쪽 여백 12).
    const narrow = /@media \(width < 48rem\)\s*\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(narrow).toMatch(/\[data-fan-page-header="fan"\] \.links a\s*\{\s*position:\s*relative;\s*margin-bottom:\s*var\(--space-3\);\s*padding-top:\s*var\(--space-3\)/);
    expect(narrow).toMatch(/\[data-fan-page-header="fan"\] \.menu\s*\{\s*z-index:\s*1/);
  });
});
