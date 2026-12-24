import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Browser builds (`process.browser`) read a catalog's text from the language pack, which arrives after the page's
// first scripts. A module that reads translations while it loads (a table built with additionalLocales, say)
// would freeze English for good, so its catalog must stay a plain object. This loads every module that imports
// a catalog in browser mode, with no pack loaded, and fails if one of the split catalogs was read.
(process as { browser?: boolean }).browser = true;

const root = process.cwd();
function walk(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === "node_modules" || entry.name === "catalogs" ? [] : walk(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
const consumers = ["app", "components", "features", "lib", "server"].flatMap(walk)
  .filter((path) => /catalogs\//.test(readFileSync(join(root, path), "utf8")));
const loaders = import.meta.glob("../{app,components,features,lib,server}/**/*.{ts,tsx}");

const splitCatalogs = new Set(readdirSync(join(root, "i18n/catalogs")).filter((name) => readFileSync(join(root, "i18n/catalogs", name), "utf8").includes("splitMessages(")).map((name) => name.replace(/\.ts$/, "")));

describe("language packs", () => {
  it("nothing lists or spreads the keys of a split catalog", () => {
    // In the browser a split catalog only answers `messages.mId` and `messages[id]`; it has no keys to list.
    const wholeUse: string[] = [];
    for (const path of consumers) {
      const source = readFileSync(join(root, path), "utf8");
      for (const imported of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'][^"']*catalogs\/([^"']+)["']/g)) {
        if (!splitCatalogs.has(imported[2])) continue;
        for (const part of imported[1].split(",")) {
          const alias = /^\s*messages(?:\s+as\s+(\w+))?\s*$/.exec(part);
          if (!alias) continue;
          const name = alias[1] ?? "messages";
          const whole = new RegExp(`(?:(?<![\\w.$])|(?<=\\.\\.\\.))${name}(?![\\w$])(?!\\s*[.\\[])`);
          source.split("\n").forEach((line, index) => { if (!/^\s*import\b/.test(line) && whole.test(line)) wholeUse.push(`${path}:${index + 1} ${name} (${imported[2]})`); });
        }
      }
    }
    expect(wholeUse.join(" | "), "keep these catalogs plain objects (drop splitMessages from them)").toBe("");
  });


  it("no module reads a split catalog while it loads", async () => {
    const { earlyReads } = await import("./pack-registry");
    expect(consumers.length).toBeGreaterThan(200);
    for (const path of consumers) {
      // Server-only pages refuse to load in a browser test; they never run there either.
      await loaders[`../${path}`]?.().catch(() => undefined);
    }
    expect([...earlyReads].sort(), `make these catalogs plain objects again (see the comment above): ${[...earlyReads].sort().join(" ")}`).toEqual([]);
  }, 180000);
});
