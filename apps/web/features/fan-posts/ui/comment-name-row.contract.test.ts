import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const detailCss = read("features/fan-posts/ui/post-detail.module.css");
const headerCss = read("features/fan-posts/ui/post-comments.module.css");
const noticeCss = read("features/fanpage/ui/notice-comments.module.css");
const markCss = read("features/groups/ui/group-artist-mark.module.css");
const markTsx = read("features/groups/ui/group-artist-mark.tsx");

function block(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]+)\\}`));
  if (!match) throw new Error(`Missing CSS selector: ${selector}`);
  return match[1].replace(/\s+/g, " ");
}

// FB-1207 R3: the name row must not take the 44 press size or the 32 avatar height, or the comment body sits too far under the name.
describe("comment name row stays as high as the name text", () => {
  it("keeps the name row at 20 (notice 18) in fan post, group and notice comments", () => {
    expect(block(detailCss, ".commentMeta")).toMatch(/min-height:\s*20px/);
    expect(block(noticeCss, ".commentMeta")).toMatch(/min-height:\s*18px/);
  });

  it("hangs the avatar from the row top so it does not set the row height", () => {
    expect(detailCss).toMatch(/\.commentList > li \.commentMeta > :is\(img, \[data-member-avatar\]\) \{[^}]*top:\s*0;/);
  });

  it("keeps the 44 press area of the menu through a negative margin, not through the row height", () => {
    expect(block(headerCss, ".headerAction")).toMatch(/margin-block:\s*calc\(var\(--space-8\) - var\(--space-12\)\)/);
    expect(block(headerCss, ".headerAction > button")).toMatch(/min-height:\s*44px/);
  });

  // FB-1207 R4: a long name must not push the tag and the time to a second line 20px under it.
  it("lets only the name shrink (ellipsis) and wrap only when its 5em floor does not fit", () => {
    expect(block(detailCss, ".commentMeta > *")).toMatch(/flex:\s*none/);
    const name = block(detailCss, ".commentMeta > :is(strong, .commentIdentity)");
    expect(name).toMatch(/flex:\s*1 1 5em/);
    expect(name).toMatch(/min-width:\s*0/);
    expect(name).toMatch(/max-width:\s*max-content/);
    expect(block(detailCss, ".commentIdentity > strong")).toMatch(/flex:\s*0 1 auto/);
  });
  // FB-1207 R5: on a narrow indented reply the artist tag (97-109px) pushed the time to a second line 25px under the name.
  it("turns the artist tag into the check icon alone when the name row is too narrow, words kept for screen readers", () => {
    expect(block(detailCss, ".commentMeta")).toMatch(/container-type:\s*inline-size/);
    expect(block(detailCss, ".commentMeta")).toMatch(/flex:\s*1 1 0/);
    const narrow = markCss.match(/@container \(max-width:\s*(\d+)px\) \{([\s\S]*)\}\s*$/);
    if (!narrow) throw new Error("Missing @container block in group-artist-mark.module.css");
    expect(Number(narrow[1])).toBeGreaterThanOrEqual(240);
    expect(narrow[2]).toMatch(/\.mark\[data-fan-tag\] \{[^}]*width:\s*22px;[^}]*padding:\s*0/);
    expect(narrow[2]).toMatch(/\.label \{[^}]*clip-path:\s*inset\(50%\)/);
    expect(markTsx).toMatch(/<span className=\{markStyles\.label\}>\{fanUiText\(locale, "artistTag"\)\}<\/span>/);
  });
  // FB-1207 R6: an old comment's full time ("2026. 11. 20. 오전 10:00", ~134px) did not fit a narrow reply row and dropped to a second line 25px under the name.
  it("writes the short comment time in every comment and reply name row", () => {
    for (const file of ["features/fan-posts/ui/fan-post-detail.tsx", "features/fan-posts/ui/cheer-replies.tsx", "features/groups/ui/group-post-comments.tsx"]) {
      expect(read(file), file).toMatch(/<RelativeTime value=\{(comment|reply)\.createdAt\} locale=\{locale\} compact \/>/);
    }
    // Notice comments keep DESIGN's absolute date (no relative time, design-lint N23) in the same short form.
    expect(read("features/fanpage/ui/notice-comments.tsx")).toMatch(/<AbsoluteTime value=\{comment\.createdAt\} locale=\{locale\} format=\{\(value, language, timeZone\) => compactDateLabel\(value, language, Date\.now\(\), timeZone\)\} exactTitle \/>/);
  });
});
