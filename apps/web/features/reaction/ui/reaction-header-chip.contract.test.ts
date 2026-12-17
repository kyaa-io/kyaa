import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "features/reaction/ui/reaction-action.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// Report 2026-12-17: the fan page like chip looked the same as the fan verification chip beside it and went unnoticed.
describe("fan page header like chip", () => {
  it("fills the chip with the accent colour only while it can still be pressed", () => {
    expect(css).toContain('.pill:not([data-reaction-complete="true"])>a,.pill:not([data-reaction-complete="true"])>button:not(:disabled){border-color:var(--color-accent);background:var(--color-accent);color:var(--color-surface)}');
  });

  it("keeps the loading and pressed states on the white and soft faces", () => {
    expect(css).toContain('.pill[data-reaction-complete="true"]>button{background:var(--color-accent-soft)}');
    expect(css).toMatch(/\.pill>a,\.pill>button\{[^}]*background:var\(--color-surface\)/);
  });

  it("keeps the chip height at 28 beside the other header chips", () => {
    expect(css).toMatch(/\.pill>a,\.pill>button\{[^}]*height:28px/);
  });
});
