import { describe, expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { formatFollowerCount, parseFollowerInput, platformFollowerSchema } from "./platform-followers";

describe("parseFollowerInput", () => {
  it("empty is unconfirmed, 0 is a confirmed zero", () => {
    expect(parseFollowerInput("")).toBeNull();
    expect(parseFollowerInput("   ")).toBeNull();
    expect(parseFollowerInput("0")).toEqual({ count: 0, digits: null, sourceText: null });
  });
  it("a plain number is exact, with or without thousands commas", () => {
    expect(parseFollowerInput("1088")).toEqual({ count: 1088, digits: null, sourceText: null });
    expect(parseFollowerInput("1,088")).toEqual({ count: 1088, digits: null, sourceText: null });
  });
  it("a number with a unit keeps the platform's wording and says how many digits are real", () => {
    expect(parseFollowerInput("1.2만")).toEqual({ count: 12000, digits: 2, sourceText: "1.2만" });
    expect(parseFollowerInput("50K")).toEqual({ count: 50000, digits: 2, sourceText: "50K" });
    expect(parseFollowerInput("17.3M")).toEqual({ count: 17300000, digits: 3, sourceText: "17.3M" });
    expect(parseFollowerInput("0.5k")).toEqual({ count: 500, digits: 1, sourceText: "0.5k" });
    expect(parseFollowerInput("1.5억")).toEqual({ count: 150000000, digits: 2, sourceText: "1.5억" });
  });
  it("anything else is not a count", () => {
    for (const bad of ["abc", "-5", "1.2.3", "12,34", "1.2345K", "1e5", "만", "12 명"]) expect(parseFollowerInput(bad)).toBeUndefined();
  });
});

describe("formatFollowerCount", () => {
  it("shows under 1,000 as is, 0 included", () => {
    expect(formatFollowerCount(0, null, null, "en")).toBe("0");
    expect(formatFollowerCount(999, null, null, "en")).toBe("999");
  });
  it("shrinks 1,000 and up to K/M with one decimal, always rounding down", () => {
    expect(formatFollowerCount(1000, null, null, "en")).toBe("1K");
    expect(formatFollowerCount(1088, null, null, "en")).toBe("1K");
    expect(formatFollowerCount(12345, null, null, "en")).toBe("12.3K");
    expect(formatFollowerCount(19960, null, null, "en")).toBe("19.9K");
    expect(formatFollowerCount(999999, null, null, "en")).toBe("999.9K");
    expect(formatFollowerCount(17300000, null, null, "en")).toBe("17.3M");
  });
  it("never shows more digits than a rounded count had", () => {
    expect(formatFollowerCount(19960, 2, null, "en")).toBe("19K");
    expect(formatFollowerCount(1234567, 2, null, "en")).toBe("1.2M");
    expect(formatFollowerCount(1234567, 1, null, "en")).toBe("1M");
    expect(formatFollowerCount(12000, 3, null, "en")).toBe("12K");
  });
  it("keeps the platform's own Korean wording in Korean and never shows it in another language", () => {
    expect(formatFollowerCount(12000, 2, "1.2만", "ko")).toBe("1.2만");
    expect(formatFollowerCount(4283000, 4, "428.3만", "ko")).toBe("428.3만");
    expect(formatFollowerCount(4283000, 4, "428.3만", "en")).toBe("4.2M");
    expect(formatFollowerCount(3300000, 3, "330만", "en")).toBe("3.3M");
    for (const locale of APP_LOCALES.filter((l) => !["ko", "ja", "zh-Hans", "zh-Hant"].includes(l))) {
      expect(formatFollowerCount(4283000, 4, "428.3만", locale)).not.toMatch(/[만万萬億亿]/);
    }
  });
  it("keeps wording that reads the same in every language", () => {
    for (const locale of APP_LOCALES) expect(formatFollowerCount(50000, 2, "50K", locale)).toBe("50K");
  });
  it("reads ten-thousands in ja and zh from the count itself; ko with no stored wording stays K/M", () => {
    expect(formatFollowerCount(4283000, null, null, "ko")).toBe("4.2M");
    expect(formatFollowerCount(4283000, 4, "428.3만", "ja")).toBe("428.3万");
    expect(formatFollowerCount(4283000, null, null, "zh-Hans")).toBe("428.3万");
    expect(formatFollowerCount(4283000, null, null, "zh-Hant")).toBe("428.3萬");
    expect(formatFollowerCount(3300000, 3, "330만", "ja")).toBe("330万");
    expect(formatFollowerCount(123456789, null, null, "ja")).toBe("1.2億");
    expect(formatFollowerCount(1234, null, null, "ja")).toBe("1,234");
    expect(formatFollowerCount(19960, 2, null, "zh-Hans")).toBe("1.9万");
  });
});

describe("platformFollowerSchema url", () => {
  const base = { platform: "instagram", count: 1000 };
  it("takes an https address, null or none", () => {
    expect(platformFollowerSchema.safeParse({ ...base, url: "https://www.instagram.com/a/" }).success).toBe(true);
    expect(platformFollowerSchema.safeParse({ ...base, url: null }).success).toBe(true);
    expect(platformFollowerSchema.safeParse(base).success).toBe(true);
  });
  it("refuses anything but https", () => {
    expect(platformFollowerSchema.safeParse({ ...base, url: "javascript:alert(1)" }).success).toBe(false);
    expect(platformFollowerSchema.safeParse({ ...base, url: "http://www.instagram.com/a/" }).success).toBe(false);
  });
});
