import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { DATE_FONT_MIN, DATE_MAX_WIDTH, fitDateLineSize } from "@/features/chemi/ui/result/save-result-image";
import { fortuneShareArt, kstDateLine } from "./result-copy";

/** 2026-11-19 한국 한낮. */
const AT = Date.parse("2026-11-19T12:00:00+09:00");

function luminance([r, g, b]: number[]) {
  const lin = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
}

/**
 * 글자 폭 대역(em 단위로 크기에 곱한다). 한중일은 전각 1em, 결합 기호는 0, 공백·ASCII 문장부호 0.35em,
 * 나머지(라틴·키릴·태국·베트남)는 0.62em. 실제 브라우저에서 잰 폭보다 항상 크게 나오도록 넉넉하게 잡았다(아래 '실측 표본' 시험이 확인).
 */
function estimateEm(text: string) {
  let em = 0;
  for (const char of text.normalize("NFD")) {
    if (/\p{M}/u.test(char)) continue;
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(char)) em += 1;
    else if (/[\s!-/:-@[-`{-~]/u.test(char)) em += 0.35;
    else em += 0.62;
  }
  return em;
}
const widthOf = (text: string, size: number) => estimateEm(text) * size;

/** 2026·2027 년 모든 날짜(한국 날짜 기준). 달·요일 이름이 가장 긴 날이 어느 날인지는 언어마다 달라 하루도 빼지 않는다. */
const EVERY_DAY = Array.from({ length: 730 }, (_, index) => Date.parse("2026-01-01T12:00:00+09:00") + index * 86_400_000);

describe("공유 카드 날짜 줄", () => {
  it("13개 언어 모두 양력 2026년 11월 19일을 그 언어 형식으로 쓴다", () => {
    for (const locale of APP_LOCALES) {
      const line = kstDateLine(locale, AT);
      expect(line, locale).toMatch(/2026/);
      expect(line, locale).toMatch(/19/);
    }
    // 요일 괄호는 Node·브라우저의 ICU 버전에 따라 다르다.
    expect(kstDateLine("ko", AT)).toMatch(/^2026년 11월 19일 \(?목\)?$/);
    expect(kstDateLine("en", AT)).toBe("Thu, November 19, 2026");
    expect(kstDateLine("ja", AT)).toBe("2026年11月19日(木)");
    // 태국어도 불기(2569)가 아니라 화면과 같은 양력 연도
    expect(kstDateLine("th", AT)).not.toMatch(/2569/);
  });

  it("13개 언어 모두 1년 내내 36px→24px 줄임 안에서 폭 730 안에 들어온다(그리기 규칙 그대로)", () => {
    const rows: string[] = [];
    for (const locale of APP_LOCALES) {
      let worst = { size: 36, width: 0, line: "" };
      for (const at of EVERY_DAY) {
        const line = kstDateLine(locale, at);
        const size = fitDateLineSize((candidate) => widthOf(line, candidate));
        const width = widthOf(line, size);
        expect(size, `${locale} ${line}`).toBeGreaterThanOrEqual(DATE_FONT_MIN);
        expect(width, `${locale} ${line} @${size}px`).toBeLessThanOrEqual(DATE_MAX_WIDTH);
        if (width > worst.width) worst = { size, width, line };
      }
      rows.push(`${locale}\t${worst.size}px\t${Math.round(worst.width)}\t${worst.line}`);
    }
    // 사람이 읽는 기록: 가장 넓은 날의 맞춤 크기와 폭. report 에 옮긴다.
    console.info(`ICU ${process.versions.icu}\n${rows.join("\n")}`);
  });

  it("맞춤 크기: 36px 에 들어오면 그대로, 넘치면 2px 씩 줄이고, 아무리 길어도 24px 에서 멈춘다", () => {
    expect(fitDateLineSize(() => 100)).toBe(36);
    expect(fitDateLineSize((size) => size * 20)).toBe(36); // 720
    expect(fitDateLineSize((size) => size * 22)).toBe(32); // 36·22=792, 34·22=748, 32·22=704
    expect(fitDateLineSize(() => 5000)).toBe(24);
  });

  it("다른 브라우저(ICU)가 내는 더 긴 형식도 24px 안에서 들어온다 — Chrome 149·Safari 26.5·Firefox 151 에서 잰 표본", () => {
    // 몽골어는 Chrome 에 데이터가 없어 영어로 나오지만 Safari·Firefox 는 실제 몽골어를 낸다(36px 에서 실측 폭 774px 로 넘침 → 34px 로 줄어 729px).
    const samples: [string, number][] = [
      ["2026 оны арван хоёрдугаар сарын 28, Да гараг", 774],
      ["Th 6, ngày 30 tháng 10, 2026", 455],
      ["dom., 20 de dezembro de 2026", 485],
      ["dom, 20 de septiembre de 2026", 496],
      ["2026年10月30日 周五", 332],
      ["Wed, September 30, 2026", 409],
    ];
    for (const [line, measured36] of samples) {
      // 대역이 실측보다 작으면(=시험이 낙관적이면) 여기서 걸린다.
      expect(widthOf(line, 36), line).toBeGreaterThanOrEqual(measured36);
      const size = fitDateLineSize((candidate) => widthOf(line, candidate));
      expect(widthOf(line, size), line).toBeLessThanOrEqual(DATE_MAX_WIDTH);
      // 실제 글자 폭으로 24px 에서도 한참 남는다: 실측 36px 폭 × 24/36.
      expect(measured36 * (24 / 36), line).toBeLessThan(DATE_MAX_WIDTH * 0.75);
    }
  });

  it("한국 자정 직후에도 한국 날짜로 쓴다(UTC 로는 전날)", () => {
    expect(kstDateLine("en", Date.parse("2026-11-19T00:30:00+09:00"))).toBe("Thu, November 19, 2026");
  });

  it("잉크색 위 흰 글자 대비가 14:1 이상이다", () => {
    const ratio = (1 + 0.05) / (luminance([28, 28, 28]) + 0.05);
    expect(ratio).toBeGreaterThanOrEqual(14);
  });

  it("공유 카드 사진은 큰 원본이 있는 최애는 그 파일을, 도사는 기존 아바타를 쓴다", () => {
    for (const id of ["changha", "elina", "yuna"] as const) {
      const src = fortuneShareArt(id);
      expect(src).toBe(`/chemi/fortune/share-${id}-v1.webp`);
      expect(existsSync(`public${src}`), src).toBe(true);
    }
    expect(fortuneShareArt("dosa")).toBe("/chemi/fortune/avatar-dosa-v1.jpg");
  });
});
