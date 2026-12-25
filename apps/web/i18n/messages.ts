import type { AppLocale } from "./locales";

export type TranslationLocale = Exclude<AppLocale, "ko" | "en" | "mn">;
/** Mongolian is optional per message: a message without `mn` shows English (see translate). */
export type TranslatedMessage = Readonly<Record<TranslationLocale, string>> & { readonly mn?: string };

/** Build real, typed records while keeping each screen's messages in its own bundle. */
export function additionalLocales<T>(create: (locale: TranslationLocale) => T) {
  return {
    ja: create("ja"),
    "zh-Hans": create("zh-Hans"),
    "zh-Hant": create("zh-Hant"),
    es: create("es"),
    id: create("id"),
    vi: create("vi"),
    th: create("th"),
    pt: create("pt"),
    fr: create("fr"),
    ru: create("ru"),
  };
}

/** These catalogs use numbered placeholders, not ICU expressions. */
export function translate(
  locale: AppLocale,
  translations: TranslatedMessage,
  english: string,
  values: readonly unknown[] = [],
): string {
  // A browser that has not loaded this language yet (see pack-registry.ts) shows English, never a blank.
  const message = locale === "ko" || locale === "en" ? english : translations[locale] ?? english;
  return message.replace(/\{(\d+)\}/g, (token, index: string) => {
    const position = Number(index);
    return position < values.length ? String(values[position]) : token;
  });
}

/**
 * The Mongolian side of a copy table that spreads `additionalLocales`: `build` is the same builder, run for `"mn"`.
 * Wherever a message has no Mongolian text yet (its entry is missing, so the builder reads `undefined`), the
 * English text stays, as it did before the catalogs carried Mongolian.
 */
export function mongolianOrEnglish<T>(english: T, build: (locale: TranslationLocale) => unknown): T {
  let mongolian: unknown;
  try {
    mongolian = build("mn" as TranslationLocale);
  } catch {
    return english;
  }
  return mergeMongolian(english, mongolian);
}

function mergeMongolian<T>(english: T, mongolian: unknown): T {
  if (mongolian === undefined || mongolian === null) return english;
  if (typeof english === "string") {
    if (typeof mongolian !== "string" || (mongolian.includes("undefined") && !english.includes("undefined"))) return english;
    return mongolian as T;
  }
  if (typeof english === "function") {
    if (typeof mongolian !== "function") return english;
    return ((...args: unknown[]) => {
      try {
        const text = mongolian(...args);
        return text === undefined || text === null ? (english as (...values: unknown[]) => unknown)(...args) : text;
      } catch {
        return (english as (...values: unknown[]) => unknown)(...args);
      }
    }) as T;
  }
  if (Array.isArray(english)) {
    return english.map((item, index) => mergeMongolian(item, Array.isArray(mongolian) ? mongolian[index] : undefined)) as T;
  }
  if (english !== null && typeof english === "object") {
    const source = (typeof mongolian === "object" ? mongolian : {}) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(english).map(([key, value]) => [key, mergeMongolian(value, source[key])])) as T;
  }
  return english;
}
