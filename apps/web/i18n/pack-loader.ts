import type { AppLocale } from "./locales";
import type { TranslationLocale } from "./messages";
import { isPackReady, markPackFailed, packLocale } from "./pack-registry";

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
const retryDelayMs = 1000;

async function fetchPack(needed: TranslationLocale) {
  try {
    await packLoaders[needed]();
  } catch {
    // One more try after a pause. If that fails too the pack is marked failed, so the page shows English instead of asking again on every render.
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    await packLoaders[needed]().catch(() => markPackFailed(needed));
  }
}

/** Loads the pack of a language once; the module registers its text when it runs. Never rejects. */
export function loadLocalePack(locale: AppLocale): Promise<unknown> {
  const needed = packLocale(locale);
  if (needed === null || isPackReady(locale)) return Promise.resolve();
  let promise = pending.get(needed);
  if (!promise) pending.set(needed, promise = fetchPack(needed));
  return promise;
}
