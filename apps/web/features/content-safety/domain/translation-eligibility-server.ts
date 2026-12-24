import { francAll } from "franc-min";
import type { AppLocale } from "@/i18n/locales";
import { translationVerdict } from "./translation-eligibility";

/** For server code and tests, where the language detector is always at hand. A browser screen uses ../ui/translation-detector.ts so the library is not in its first download. */
export function shouldOfferTranslation(sourceText: string, locale: AppLocale): boolean {
  return translationVerdict(sourceText, locale, francAll) === "offer";
}
