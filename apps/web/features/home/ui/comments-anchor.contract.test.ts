import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// Report 2026-12-24 (FLENO-PROD-VERIFY-1224 #5): back from sign-in at `#comments`, the comment box sat under the fixed header
// (scroll-margin-top 0). The margin is the header stack itself (--fan-header-height, which already adds the consent bar).
describe("#comments anchors stay below the fixed header", () => {
  it.each([
    ["features/home/ui/home-notice-participation.module.css", ".comments"],
    ["features/fanpage/ui/notice-comments.module.css", ".anchor"],
    ["features/fan-posts/ui/post-detail.module.css", ".comments"],
    ["features/wave-volunteer/ui/wave-meeting.module.css", ".comments"],
  ])("%s %s reserves the header height", (file, selector) => {
    const body = css(file).split("\n").filter(line => line.includes(`${selector}`)).join("\n");
    expect(body, `${file} ${selector}`).toMatch(/scroll-margin-top:\s*calc\(var\(--fan-header-height[^)]*\)\s*\+\s*var\(--space-\d+\)\)/);
  });

  it("the notice comment list carries the anchor class only when it is the page's #comments target", () => {
    const tsx = readFileSync(resolve(process.cwd(), "features/fanpage/ui/notice-comments.tsx"), "utf8");
    expect(tsx).toContain('<div id={preview ? undefined : "comments"} className={preview ? undefined : styles.anchor}>');
  });
});
