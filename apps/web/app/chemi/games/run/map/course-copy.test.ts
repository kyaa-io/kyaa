import { expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { coursePlaces, getCourseCopy } from "./course-copy";

const tokens = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

it("has every course string in all 13 languages with the same placeholders as the Korean original", () => {
  expect(APP_LOCALES).toHaveLength(13);
  const ko = getCourseCopy("ko");
  for (const locale of APP_LOCALES) {
    const copy = getCourseCopy(locale);
    for (const [key, value] of Object.entries(copy)) {
      expect(value.length, `${locale}.${key}`).toBeGreaterThan(0);
      expect(tokens(value), `${locale}.${key}`).toEqual(tokens(ko[key as keyof typeof ko]));
    }
    expect(coursePlaces(locale), locale).toHaveLength(5);
  }
});

it("keeps the Korean place names the video shows", () => {
  expect(coursePlaces("ko")).toEqual(["양평 휴게소", "런앤뮤직 페스티벌", "호텔 찜닭 야식", "하회마을", "월영교 야경"]);
});
