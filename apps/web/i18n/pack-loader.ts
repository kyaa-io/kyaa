import type { AppLocale } from "./locales";
import type { TranslationLocale } from "./messages";
import { isPackReady, packLocale } from "./pack-registry";

const packLoaders: Record<TranslationLocale, () => Promise<unknown>> = {
  ja: () => import("./packs/ja"),
  "zh-Hans": () => import("./packs/zh-Hans"),
  "zh-Hant": () => import("./packs/zh-Hant"),
  es: () => import("./packs/es"),
  id: () => import("./packs/id"),
  vi: () => import("./packs/vi"),
  th: () => import("./packs/th"),
  pt: () => import("./packs/pt"),
  fr: () => import("./packs/fr"),
  ru: () => import("./packs/ru"),
};

const pending = new Map<TranslationLocale, Promise<unknown>>();

/** Loads the pack of a language once; the module registers its text when it runs. */
export function loadLocalePack(locale: AppLocale): Promise<unknown> {
  const needed = packLocale(locale);
  if (needed === null || isPackReady(locale)) return Promise.resolve();
  let promise = pending.get(needed);
  // A pack that cannot be fetched leaves the page in English (see translate) rather than an error page; the next switch tries again.
  if (!promise) pending.set(needed, promise = packLoaders[needed]().catch(() => { pending.delete(needed); }));
  return promise;
}
