import { expect, it } from "vitest";
import { TAROT_CHARACTERS } from "@/features/chemi/tarot/script";
import { APP_LOCALES } from "@/i18n/locales";
import { overviewSummary } from "./summary";

const load = async (locale: string) => (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default.home;
const combos = Array.from({ length: 8 }, (_, bits) => [0, 1, 2].map(index => Boolean(bits & (1 << index))));

it("13개 언어·최애 4명·점술 8조합: 그 언어의 한 문장이고, 빈자리와 다른 언어 글자가 없다", async () => {
  for (const locale of APP_LOCALES) {
    const home = await load(locale);
    for (const { key } of TAROT_CHARACTERS) for (const signals of combos) {
      const line = overviewSummary(key, locale, home, signals);
      const where = `${locale} ${key} ${signals}: ${line}`;
      expect(line, where).not.toMatch(/[{}\n]|undefined/);
      // 문장 하나: 문장 끝 부호는 많아야 하나이고 맨 끝에만 온다(태국어는 부호를 쓰지 않는다).
      expect(line.slice(0, -1), where).not.toMatch(/[.!?。！？…]/u);
      if (locale !== "ko") expect(line, where).not.toMatch(/[가-힣]/);
    }
  }
});

it("한국어는 원문 그대로: 엘리나는 해요체 원문, 창하·유나는 반말, 도사는 하오체", async () => {
  const home = await load("ko");
  const quiet = [false, false, false], two = [true, false, true];
  expect(overviewSummary("elina", "ko", home, quiet)).toBe("오늘은 익숙한 일부터 천천히 해봐요.");
  expect(overviewSummary("elina", "ko", home, two)).toBe("오늘의 운세 및 오늘의 타로에서 좋은 흐름이 보여요.");
  for (const key of ["changha", "yuna"] as const) {
    expect(overviewSummary(key, "ko", home, quiet)).toBe("오늘은 익숙한 일부터 천천히 해봐.");
    expect(overviewSummary(key, "ko", home, two)).toBe("오늘의 운세 및 오늘의 타로에서 좋은 흐름이 보여.");
  }
  expect(overviewSummary("dosa", "ko", home, quiet)).toBe("오늘은 익숙한 일부터 천천히 해 보시오.");
});

it("영어 카드의 한마디는 영어 원문이다", async () => {
  const home = await load("en");
  expect(overviewSummary("elina", "en", home, [false, false, false])).toBe("Start slowly with something familiar today.");
  expect(overviewSummary("changha", "en", home, [true, false, false])).toBe("Things look promising in Daily fortune.");
});
