import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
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

describe("공유 카드 날짜 줄", () => {
  it("13개 언어 모두 양력 2026년 11월 19일을 그 언어 형식으로 쓴다", () => {
    for (const locale of APP_LOCALES) {
      const line = kstDateLine(locale, AT);
      expect(line, locale).toMatch(/2026/);
      expect(line, locale).toMatch(/19/);
      expect(line.length, locale).toBeLessThan(40);
    }
    // 요일 괄호는 Node·브라우저의 ICU 버전에 따라 다르다.
    expect(kstDateLine("ko", AT)).toMatch(/^2026년 11월 19일 \(?목\)?$/);
    expect(kstDateLine("en", AT)).toBe("Thu, November 19, 2026");
    expect(kstDateLine("ja", AT)).toBe("2026年11月19日(木)");
    // 태국어도 불기(2569)가 아니라 화면과 같은 양력 연도
    expect(kstDateLine("th", AT)).not.toMatch(/2569/);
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
