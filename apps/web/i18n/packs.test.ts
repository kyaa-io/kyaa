import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { additionalLocales } from "./messages";
import { isPackReady, packLocale, registerPack, splitMessages, type PackLocale } from "./pack-registry";

// `npm run i18n:packs` rewrites the packs from the catalogs; without it this test checks they are up to date.
const sources = import.meta.glob("./catalogs/*.ts", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const catalogs = import.meta.glob("./catalogs/*.ts", { eager: true }) as Record<string, { messages?: Record<string, Record<string, string>> }>;
// Mongolian comes last: its pack only holds the messages that have a Mongolian text.
const locales = [...Object.keys(additionalLocales((locale) => locale)), "mn"] as PackLocale[];

function buildPack(locale: PackLocale) {
  const pack: Record<string, Record<string, string | undefined>> = {};
  for (const [path, source] of Object.entries(sources)) {
    const id = /splitMessages\("([^"]+)"\)/.exec(source)?.[1];
    if (!id) continue;
    const messages = catalogs[path].messages!;
    pack[id] = Object.fromEntries(Object.entries(messages).flatMap(([key, translations]) => {
      const text = (translations as Record<string, string | undefined>)[locale];
      return text === undefined && locale === "mn" ? [] : [[key, text]];
    }));
  }
  return pack;
}

describe("i18n language packs", () => {
  const written = import.meta.glob("./packs/*.json", { eager: true, import: "default" }) as Record<string, unknown>;

  for (const locale of locales) {
    it(`${locale} pack matches the catalogs`, () => {
      const expected = buildPack(locale);
      if (process.env.I18N_PACKS_WRITE === "1") {
        writeFileSync(`${process.cwd()}/i18n/packs/${locale}.json`, `${JSON.stringify(expected)}\n`);
        return;
      }
      expect(written[`./packs/${locale}.json`], `run npm run i18n:packs in apps/web (${locale})`).toEqual(expected);
    });
  }

  it("covers every catalog that splits", () => {
    const ids = Object.values(sources).flatMap((source) => /splitMessages\("([^"]+)"\)/.exec(source)?.[1] ?? []);
    expect(ids.length).toBeGreaterThan(50);
    for (const id of ids) expect(sources[`./catalogs/${id}.ts`], id).toBeDefined();
  });

  it("every translation of every pack is a non-empty string", () => {
    for (const locale of locales) {
      for (const [id, entries] of Object.entries(buildPack(locale))) {
        for (const [key, text] of Object.entries(entries)) expect(typeof text === "string" && text.length > 0, `${locale} ${id} ${key}`).toBe(true);
      }
    }
  });
});

describe("browser stand-in for a catalog", () => {
  it("reads text only after the language's pack is registered", () => {
    (process as { browser?: boolean }).browser = true;
    const stub = splitMessages<Record<string, Record<string, string>>>("demo-catalog");
    expect(stub.mAbc.fr).toBeUndefined();
    expect(isPackReady("fr")).toBe(false);
    registerPack("fr", { "demo-catalog": { mAbc: "Bonjour" } });
    expect(stub.mAbc.fr).toBe("Bonjour");
    expect(stub.mAbc.ja).toBeUndefined();
    expect(isPackReady("fr")).toBe(true);
    (process as { browser?: boolean }).browser = false;
    expect(isPackReady("ja")).toBe(true);
  });

  it("needs no pack for Korean or English, and waits for the Mongolian pack in a browser", () => {
    for (const locale of ["ko", "en"] as const) {
      expect(packLocale(locale)).toBeNull();
      expect(isPackReady(locale)).toBe(true);
    }
    expect(packLocale("mn")).toBe("mn");
    (process as { browser?: boolean }).browser = true;
    expect(isPackReady("mn")).toBe(false);
    registerPack("mn", { "demo-mn": { mAbc: "Сайн байна уу" } });
    expect(splitMessages<Record<string, Record<string, string>>>("demo-mn").mAbc.mn).toBe("Сайн байна уу");
    expect(isPackReady("mn")).toBe(true);
    (process as { browser?: boolean }).browser = false;
  });
});
