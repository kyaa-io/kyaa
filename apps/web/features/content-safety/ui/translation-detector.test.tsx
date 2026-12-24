// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";

const { loaded } = vi.hoisted(() => ({ loaded: vi.fn() }));
vi.mock("franc-min", async importOriginal => { loaded(); return importOriginal(); });

const ENGLISH = "We are so excited to see everyone at the concert tonight!";
const SPANISH = "Estoy muy feliz de compartir este momento con todos ustedes.";

describe("language detector loading", () => {
  it("does not load franc-min for text that needs no detection", async () => {
    const { useTranslationOffers } = await import("./translation-detector");
    const { result } = renderHook(() => useTranslationOffers(["엘리나 유튜브 재개!!", "Hello!", ENGLISH], "ko"));
    expect(result.current).toEqual([false, true, true]);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(loaded).not.toHaveBeenCalled();
  });

  it("loads franc-min once, only when long Latin text needs it, then answers like the server", async () => {
    const { useTranslationOffers } = await import("./translation-detector");
    const texts = [ENGLISH, SPANISH, "Hello!"];
    const { result } = renderHook(() => useTranslationOffers(texts, "en"));
    // Before the detector arrives, text that needs it is not offered; text that needs none is.
    expect(result.current).toEqual([false, false, true]);
    await waitFor(() => expect(result.current).toEqual([false, true, true]));
    expect(loaded).toHaveBeenCalledTimes(1);
    const second = renderHook(() => useTranslationOffers(texts, "en"));
    expect(second.result.current).toEqual([false, true, true]);
  });

  it("answers exactly like the always-loaded server check for every language", async () => {
    const { useTranslationOffers } = await import("./translation-detector");
    // Imported here, not at the top: this module loads franc-min statically, which would spoil the load counts above.
    const { shouldOfferTranslation } = await import("../domain/translation-eligibility-server");
    const texts = ["엘리나 유튜브 재개!!", "오늘도 KPOP 공연 정말 즐거웠어요", "今日のライブは本当に楽しかったです！", "Hello!", "🎉 123", ENGLISH, SPANISH,
      "Merci beaucoup de partager ce moment avec nous ce soir.", "Terima kasih sudah datang ke konser kami hari ini semuanya.", "Дякуємо всім за чудовий вечір, ми дуже раді бачити вас сьогодні на концерті!"];
    for (const locale of APP_LOCALES) {
      const { result } = renderHook(() => useTranslationOffers(texts, locale));
      await waitFor(() => expect(result.current).toEqual(texts.map(text => shouldOfferTranslation(text, locale))));
    }
  });
});
