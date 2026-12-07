import {describe, expect, it} from "vitest";
import {APP_LOCALES} from "./locales";
import {RELATIVE_TIME_MAX_DAYS, compactDateLabel, compactTimeLabel, exactTimeLabel, formatRelativeTime} from "./relative-time";

const now = Date.parse("2026-11-04T03:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();
const S = 1000, M = 60 * S, H = 60 * M, D = 24 * H;

describe("formatRelativeTime", () => {
  it("covers the boundaries in ko", () => {
    expect(formatRelativeTime(ago(59 * S), "ko", now)).toBe("방금 전");
    expect(formatRelativeTime(ago(60 * S), "ko", now)).toBe("1분 전");
    expect(formatRelativeTime(ago(59 * M), "ko", now)).toBe("59분 전");
    expect(formatRelativeTime(ago(60 * M), "ko", now)).toBe("1시간 전");
    expect(formatRelativeTime(ago(23 * H), "ko", now)).toBe("23시간 전");
    expect(formatRelativeTime(ago(24 * H), "ko", now)).toBe("1일 전");
    expect(formatRelativeTime(ago(6 * D), "ko", now)).toBe("6일 전");
  });
  it("falls back to the absolute date at the cutoff", () => {
    expect(RELATIVE_TIME_MAX_DAYS).toBe(7);
    expect(formatRelativeTime(ago(7 * D - 1), "ko", now)).toBe("6일 전");
    expect(formatRelativeTime(ago(7 * D), "ko", now)).toBeNull();
    expect(formatRelativeTime(ago(30 * D), "en", now)).toBeNull();
  });
  it("treats small clock skew as now and far future as absolute", () => {
    expect(formatRelativeTime(new Date(now + 30 * S).toISOString(), "en", now)).toBe("just now");
    expect(formatRelativeTime(new Date(now + 5 * M).toISOString(), "en", now)).toBeNull();
  });
  it("rejects invalid values", () => {
    expect(formatRelativeTime("not-a-date", "ko", now)).toBeNull();
    expect(formatRelativeTime("", "en", now)).toBeNull();
    expect(formatRelativeTime(ago(M), "en", Number.NaN)).toBeNull();
    expect(exactTimeLabel("not-a-date", "ko")).toBe("");
  });
  it("uses the standard formatter in every app locale", () => {
    for (const locale of APP_LOCALES) {
      const expected = new Intl.RelativeTimeFormat(locale, {numeric: "always", style: "long"}).format(-3, "hour");
      expect(formatRelativeTime(ago(3 * H), locale, now)).toBe(expected);
    }
    expect(formatRelativeTime(ago(5 * M), "en", now)).toBe("5 minutes ago");
    expect(formatRelativeTime(ago(2 * D), "ja", now)).toBe("2 日前");
  });
  it("shows the catalog just-now wording in every app locale", () => {
    const expected = {ko: "방금 전", get mn() { return this.en; }, en: "just now", ja: "たった今", "zh-Hans": "刚刚", "zh-Hant": "剛剛", es: "ahora mismo", id: "baru saja", vi: "vừa xong", th: "เมื่อสักครู่", pt: "agora mesmo", fr: "à l’instant", ru: "только что"};
    for (const locale of APP_LOCALES) expect(formatRelativeTime(ago(10 * S), locale, now)).toBe(expected[locale]);
  });
  it("formats the same instant for Seoul, Los Angeles, and New York", () => {
    expect(exactTimeLabel("2026-11-04T03:00:00Z", "en")).toContain("12:00");
    expect(exactTimeLabel("2026-11-04T03:00:00Z", "en", "America/Los_Angeles")).toContain("7:00");
    expect(exactTimeLabel("2026-11-04T03:00:00Z", "en", "America/New_York")).toContain("10:00");
  });
});

describe("compactTimeLabel", () => {
  it("drops the ago suffix within seven days", () => {
    expect(compactTimeLabel(ago(30 * S), "ko", now)).toBe("방금 전");
    expect(compactTimeLabel(ago(3 * M), "ko", now)).toBe("3분");
    expect(compactTimeLabel(ago(2 * H), "ko", now)).toBe("2시간");
    expect(compactTimeLabel(ago(3 * D), "ko", now)).toBe("3일");
    expect(compactTimeLabel(ago(2 * D), "en", now)).toBe("2d");
    expect(compactTimeLabel(ago(2 * H), "mn", now)).toBe("2h");
    expect(compactTimeLabel(ago(3 * M), "ja", now)).toBe(new Intl.NumberFormat("ja", {style: "unit", unit: "minute", unitDisplay: "short"}).format(3));
  });
  it("uses month/day in the same year and the full date in another year", () => {
    expect(compactTimeLabel("2026-10-18T06:30:00Z", "ko", now)).toBe("10/18");
    expect(compactTimeLabel("2025-03-05T06:30:00Z", "ko", now)).toBe("2025.03.05");
    expect(compactTimeLabel("2026-10-18T06:30:00Z", "en", now)).toBe("Oct 18");
    expect(compactTimeLabel("2025-11-28T06:30:00Z", "en", now)).toBe("Nov 28, 2025");
    expect(compactTimeLabel("2025-11-28T06:30:00Z", "ja", now)).toBe("2025/11/28");
    expect(compactTimeLabel("2026-10-18T06:30:00Z", "ja", now)).toBe("10/18");
    expect(compactTimeLabel("2025-11-28T06:30:00Z", "fr", now)).toBe("28/11/25");
  });
  it("stays short in every app locale for an old comment", () => {
    for (const locale of APP_LOCALES) {
      const label = compactTimeLabel("2025-11-28T06:30:00Z", locale, now);
      expect(label.length).toBeGreaterThan(0);
      expect(label).not.toContain(":");
      expect(label.length).toBeLessThanOrEqual(12);
    }
    expect(compactTimeLabel("not-a-date", "ko", now)).toBe("");
    expect(compactDateLabel("not-a-date", "ko", now)).toBe("");
  });
  it("gives only the date for a recent notice comment", () => {
    expect(compactDateLabel(ago(2 * H), "ko", now)).toBe("11/4");
    expect(compactDateLabel(ago(2 * H), "en", now)).toBe("Nov 4");
  });
});
