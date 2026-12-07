import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const detailCss = read("features/fan-posts/ui/post-detail.module.css");
const headerCss = read("features/fan-posts/ui/post-comments.module.css");
const noticeCss = read("features/fanpage/ui/notice-comments.module.css");

function block(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]+)\\}`));
  if (!match) throw new Error(`Missing CSS selector: ${selector}`);
  return match[1].replace(/\s+/g, " ");
}

// FB-1207: the name row must not take the 44 press size, or the comment body sits too far under the name.
describe("comment name row stays as high as the avatar", () => {
  it("keeps the name row at 32 in fan post, group and notice comments", () => {
    expect(block(detailCss, ".commentMeta")).toMatch(/min-height:\s*32px/);
    expect(block(noticeCss, ".commentMeta")).toMatch(/min-height:\s*32px/);
  });

  it("keeps the 44 press area of the menu through a negative margin, not through the row height", () => {
    expect(block(headerCss, ".headerAction")).toMatch(/margin-block:\s*calc\(var\(--space-8\) - var\(--space-12\)\)/);
    expect(block(headerCss, ".headerAction > button")).toMatch(/min-height:\s*44px/);
  });
});
