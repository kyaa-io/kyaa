/// <reference types="vite/client" />
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// pregate 는 바뀐 파일과 관련된 시험만 돌린다. 부르지 않는 이 지연 glob 이 화면 소스 전체를 이 시험과 '관련'으로 만든다.
const screenSources = import.meta.glob(["../{app,components,features,lib,server,seo}/**/*.{ts,tsx}", "../*.ts", "!../**/*.test.{ts,tsx}", "!../*.config.ts"]);

const root = resolve(__dirname, "../../..");
type Violation = { file: string; problem: string; found: Array<{ line: number; text: string }> };
const lint = async () => await import(/* @vite-ignore */ pathToFileURL(resolve(root, "scripts/hangul-lint.mjs")).href) as {
  checkTree(root: string): { checked: number; violations: Violation[] };
  formatViolations(violations: Violation[]): string[];
};

describe("화면 코드의 한글 고정값", () => {
  it("허용 목록 밖에 새 한글 고정값이 없다", async () => {
    const { checkTree, formatViolations } = await lint();
    const result = checkTree(root);
    expect(Object.keys(screenSources).length).toBeGreaterThan(500);
    expect(result.checked).toBeGreaterThan(500);
    expect(formatViolations(result.violations).join("\n")).toBe("");
  }, 120_000);
});
