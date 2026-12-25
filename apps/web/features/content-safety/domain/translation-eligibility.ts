import type { AppLocale } from "@/i18n/locales";

/** The `francAll` of franc-min. This file never imports it: the library is large, so a screen receives it only when a text really needs language detection (see ../ui/translation-detector.ts). */
export type LanguageDetector = (text: string) => ReadonlyArray<readonly [string, number]>;
/** `detect`: the answer depends on the language detector, which has not been supplied. */
export type TranslationVerdict = "offer" | "skip" | "detect";

/** Ignore addresses/mentions: their Latin letters are not the language of the post. */
export function translationVerdict(sourceText: string, locale: AppLocale, detector: LanguageDetector | null): TranslationVerdict {
  const text = sourceText.normalize("NFC").replace(/https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|@[\p{L}\p{N}_]+/giu, "");
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length) return "skip";
  const count = (pattern: RegExp) => letters.filter(letter => pattern.test(letter)).length;
  const hangul = count(/\p{Script=Hangul}/u);
  const kana = count(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
  const han = count(/\p{Script=Han}/u);
  const thai = count(/\p{Script=Thai}/u);
  if (locale === "ko" && hangul / letters.length >= 0.7) return "skip";
  // Short Korean comments often carry Latin tokens ("[시험] D1 dev2 댓글"): Hangul is still the language of the text.
  if (locale === "ko" && letters.length < 20 && hangul >= 2 && hangul / letters.length >= 0.3) return "skip";
  if (locale === "ja" && kana > 0 && (kana + han) / letters.length >= 0.7) return "skip";
  if (locale === "mn" && /[ӨөҮү]/u.test(text) && count(/\p{Script=Cyrillic}/u) / letters.length >= 0.7) return "skip";
  if (locale === "th" && thai / letters.length >= 0.7) return "skip";
  if (letters.length < 20 || (count(/\p{Script=Latin}/u) !== letters.length && !(locale === "ru" && count(/\p{Script=Cyrillic}/u) / letters.length >= 0.7))) return "offer";
  const languages: Partial<Record<AppLocale, string>> = { get mn() { return this.en; }, en: "eng", es: "spa", id: "ind", vi: "vie", pt: "por", fr: "fra", ru: "rus" };
  if (!languages[locale]) return "offer";
  if (!detector) return "detect";
  const [first, second] = detector(text);
  // Scores are relative distances, not calibrated probabilities; ambiguous text stays translatable.
  return first?.[0] !== languages[locale] || (second !== undefined && first[1] - second[1] < (locale === "ru" ? 0.1 : 0.15)) ? "offer" : "skip";
}

/** Whether the text could be offered for translation, decided without the language detector (the detector can only turn an `offer` into a `skip`). */
export function mayOfferTranslation(sourceText: string, locale: AppLocale): boolean {
  return translationVerdict(sourceText, locale, null) !== "skip";
}
