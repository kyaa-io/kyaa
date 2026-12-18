import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// 제보 201255 · FB-1217-CREATOR-NOTICE-IMAGE-720: 공지 본문 그림은 홈 공지와 크리에이터 공지 모두 PC 읽기 폭(720) 안에 둔다.
const css = readFileSync(join(__dirname, "notice-detail.module.css"), "utf8");
const wide = css.slice(css.indexOf("@media (min-width:48rem) {\n  .body img:not("), css.indexOf("@media (min-width:48rem) {\n  .body img:not(") + 700);

it("caps notice body pictures at the reading width from 768px without cropping", () => {
  expect(wide).toMatch(/\.body img:not\(\[data-shape\], a \*\) \{ width:auto; max-width:min\(100%, var\(--band-read\)\); max-height:70vh; \}/);
  expect(wide).toMatch(/\.body img\[src\^="\/images\/notices\/"\]:not\(\[src\^="\/images\/notices\/ig-"\], \[data-shape\], a \*\) \{ max-height:calc\(var\(--band-read\) \* 9 \/ 16\); \}/);
  expect(css).not.toMatch(/21 \/ 9|object-fit:\s*cover/);
});

it("keeps the 405 illustration height off creator Instagram photos (ig-*) saved in the same folder", () => {
  const rule = wide.split("\n").find(line => line.includes('img[src^="/images/notices/"]'));
  expect(rule).toContain('[src^="/images/notices/ig-"]');
});

it("leaves portrait, tall guide and link-card pictures to their own rules", () => {
  expect(wide).not.toMatch(/data-shape="/);
  expect(wide).toContain("a *");
});

it("the home notice screen no longer keeps its own copy of the picture rule", () => {
  expect(readFileSync(join(__dirname, "../../features/home/ui/home-notice-pages.module.css"), "utf8")).not.toMatch(/\bimg\b/);
});
