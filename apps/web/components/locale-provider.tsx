"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { parseAppLocale, type AppLocale } from "../i18n/locales";
import { loadLocalePack } from "../i18n/pack-loader";
import { isPackReady } from "../i18n/pack-registry";

const LocaleContext = createContext<{ locale: AppLocale; setLocale: (locale: AppLocale) => void }>({ locale: "ko", setLocale: () => {} });

export function LocaleProvider({ initialLocale, children }: { initialLocale: AppLocale; children: ReactNode }) {
  const [locale, setLocaleState] = useState(initialLocale);
  // The page keeps its current language until the next language's text has arrived, so nothing flashes in English.
  const setLocale = useCallback((next: AppLocale) => {
    if (isPackReady(next)) return setLocaleState(next);
    void loadLocalePack(next).then(() => setLocaleState(next));
  }, []);
  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return (
<LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useAppLocale() {
  return useContext(LocaleContext);
}

/** Page URLs can omit locale; explicit legacy links still select a language. */
export function usePageLocale(): AppLocale {
  const requested = useSearchParams().getAll("locale");
  const { locale } = useAppLocale();
  return requested.length === 1 ? parseAppLocale(requested[0], locale) : locale;
}
