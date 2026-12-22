import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "wave-meeting.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

type Rule = { selector: string; body: string };

function rulesIn(source: string): Rule[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
}

/** (class + attribute + pseudo-class) count, then element count — the two numbers that decide a CSS cascade tie-break. */
function specificity(selector: string): [number, number] {
  const compound = selector.replace(/\[[^\]]*\]/g, ".a");
  const pseudoClasses = (compound.match(/:(?!:)[a-z-]+(\([^)]*\))?/g) ?? []).length;
  const classes = (compound.match(/\./g) ?? []).length;
  const elements = compound
    .replace(/:(?!:)[a-z-]+(\([^)]*\))?/g, " ")
    .replace(/\.[\w-]+/g, " ")
    .split(/[\s>+~]+/)
    .filter((part) => /^[a-z]+$/i.test(part)).length;
  return [classes + pseudoClasses, elements];
}

function atLeast(a: [number, number], b: [number, number]) {
  return a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]);
}

describe("wave thermometer steam under prefers-reduced-motion", () => {
  const reduceStart = css.indexOf("@media (prefers-reduced-motion: reduce)");
  const reduceBlock = css.slice(reduceStart).match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  const steamMotion = rulesIn(css.slice(0, reduceStart)).filter(
    (rule) => rule.selector.includes(".steam") && /animation:\s*(?!none)/.test(rule.body),
  );
  const reduceStops = rulesIn(reduceBlock).filter((rule) => rule.selector.includes(".steam") && /animation:\s*none/.test(rule.body));

  it("has steam rules that move and a reduced-motion rule that stops them", () => {
    expect(steamMotion.length).toBeGreaterThan(0);
    expect(reduceStops.length).toBeGreaterThan(0);
  });

  it("makes the stop rule at least as specific as every steam rule that moves, so no heat tier keeps moving", () => {
    for (const move of steamMotion) {
      for (const selector of move.selector.split(",").map((s) => s.trim())) {
        const covered = reduceStops.some((stop) =>
          stop.selector.split(",").some((s) => atLeast(specificity(s.trim()), specificity(selector))),
        );
        expect(covered, `${selector} moves but no reduced-motion rule is as specific`).toBe(true);
      }
    }
  });
});
