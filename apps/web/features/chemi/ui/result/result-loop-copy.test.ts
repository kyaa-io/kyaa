import { expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { LOOP_ITEMS } from "@/features/chemi/domain/result-loop";
import { resultLoopCopy } from "./result-loop-copy";

it("has every sentence in all 13 languages and names contents as the chemi home does", async () => {
  for (const locale of APP_LOCALES) {
    const copy = resultLoopCopy(locale);
    const { home } = (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default;
    for (const item of LOOP_ITEMS) expect([locale, copy.names[item.content]]).toEqual([locale, home[item.thumb]]);
    for (const key of ["todayShares", "weekShares", "allShares"] as const) expect(copy[key]).toContain("{count}");
    for (const key of ["creators", "contents", "seen", "played"] as const) expect(copy[key]).toBeTruthy();
    if (locale !== "en") expect(copy.creators).not.toBe(resultLoopCopy("en").creators);
  }
});
