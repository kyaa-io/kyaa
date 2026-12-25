import type { AppLocale } from "./locales";
import type { TranslatedMessage, TranslationLocale } from "./messages";

/**
 * Browser builds do not carry the ten translated languages of every screen. The catalogs in
 * ./catalogs keep one source of truth (id -> ten languages); `npm run i18n:packs` writes the
 * same text once per language into ./packs/<locale>.json, and the browser loads only the pack
 * of the language the visitor uses. Servers and tests keep reading the catalogs directly.
 *
 * `process.browser` is how a catalog knows it is in a browser bundle: Next defines it (true in browser bundles,
 * false on the server) and drops the unused branch, so the ten languages never reach the browser. A bundler other
 * than Next (the Vite harnesses in e2e/) must define `process.browser` as false.
 */
type Pack = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** The ten catalog languages plus Mongolian, whose pack only holds the messages that have a Mongolian text. */
export type PackLocale = TranslationLocale | "mn";

const packs = new Map<PackLocale, Pack>();
const failedPacks = new Set<PackLocale>();

/** Catalogs read while their language's pack was missing. Test-only evidence; nothing in the app reads it. */
export const earlyReads = new Set<string>();

/** Korean and English live in the code: every other language reads a pack. */
export function packLocale(locale: AppLocale): PackLocale | null {
  return locale === "ko" || locale === "en" ? null : locale;
}

export function registerPack(locale: PackLocale, pack: Pack) {
  packs.set(locale, pack);
}

/** A pack that could not be fetched, even after its retry: the page stops waiting for it and shows English (see translate). */
export function markPackFailed(locale: PackLocale) {
  failedPacks.add(locale);
}

/** Servers and tests read the catalogs themselves, so no language ever waits for a pack there. A failed pack is no longer waited for. */
export function isPackReady(locale: AppLocale) {
  const needed = packLocale(locale);
  return !process.browser || needed === null || packs.has(needed) || failedPacks.has(needed);
}

const translationLocales = ["ja", "zh-Hans", "zh-Hant", "es", "id", "vi", "th", "pt", "fr", "ru"] as const satisfies readonly TranslationLocale[];

function textOf(catalogId: string, id: string, locale: string) {
  const text = packs.get(locale as PackLocale)?.[catalogId]?.[id];
  // packs-load.test.ts watches this: a catalog read before its language's pack arrived.
  if (text === undefined && !packs.has(locale as PackLocale)) earlyReads.add(catalogId);
  return text;
}

function translationsFor(catalogId: string, id: string): TranslatedMessage {
  // Listing the ten languages (`{ ...messages.m1 }`) must work like it does on the real object.
  return new Proxy({} as TranslatedMessage, {
    get: (_, locale) => typeof locale === "string" ? textOf(catalogId, id, locale) : undefined,
    ownKeys: () => [...translationLocales],
    has: (_, locale) => (translationLocales as readonly (string | symbol)[]).includes(locale),
    getOwnPropertyDescriptor: (_, locale) => typeof locale === "string" && (translationLocales as readonly string[]).includes(locale)
      ? { enumerable: true, configurable: true, writable: false, value: textOf(catalogId, id, locale) }
      : undefined,
  });
}

/** Stands in for a catalog's `messages` in browser builds: `messages.m123` reads the loaded pack when a language asks for it. */
export function splitMessages<T>(catalogId: string): T {
  const byId = new Map<string, TranslatedMessage>();
  return new Proxy({}, {
    get: (_, id) => {
      if (typeof id !== "string") return undefined;
      let entry = byId.get(id);
      if (!entry) byId.set(id, entry = translationsFor(catalogId, id));
      return entry;
    },
  }) as T;
}
