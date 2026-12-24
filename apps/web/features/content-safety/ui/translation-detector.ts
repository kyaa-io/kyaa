"use client";
import { useEffect, useMemo, useState } from "react";
import type { AppLocale } from "@/i18n/locales";
import { translationVerdict, type LanguageDetector } from "../domain/translation-eligibility";

let detector: LanguageDetector | null = null;
let loading: Promise<void> | null = null;
function loadDetector() {
  // franc-min is large and only decides long Latin-script text, so it is requested here and not with the screen.
  loading ??= import("franc-min").then(module => { detector = module.francAll; }, () => { loading = null; });
  return loading;
}

/** One answer per text: may this text be offered for translation? Text that needs the language detector is not offered until the detector has arrived. */
export function useTranslationOffers(texts: readonly string[], locale: AppLocale): readonly boolean[] {
  const [, setLoaded] = useState(false);
  const current = detector;
  const verdicts = useMemo(() => texts.map(text => translationVerdict(text, locale, current)), [texts, locale, current]);
  const needsDetector = !current && verdicts.includes("detect");
  useEffect(() => {
    if (!needsDetector) return;
    let active = true;
    void loadDetector().then(() => { if (active && detector) setLoaded(true); });
    return () => { active = false; };
  }, [needsDetector]);
  return useMemo(() => verdicts.map(verdict => verdict === "offer"), [verdicts]);
}
