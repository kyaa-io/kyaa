import { readFileSync } from "node:fs";
import { join } from "node:path";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FanPostRow } from "./fan-post-row";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: React.ComponentProps<"a"> & { href: string }) => <a href={href} {...rest}>{children}</a> }));
afterEach(cleanup);
const row = (props: Partial<React.ComponentProps<typeof FanPostRow>>) => render(<FanPostRow href="/p" locale="ko" title="글" {...props} />).container;

describe("post row thumbnail", () => {
  const photo = "/api/content-assets/a?size=thumbnail";
  const cell = (c: HTMLElement) => c.querySelector("[data-fan-post-thumb]");
  it("shows the first photo in the thumbnail cell", () => {
    const c = row({ thumbnail: photo });
    expect(cell(c)?.querySelector("img")?.getAttribute("src")).toBe(photo);
  });
  it("draws no cell, logo, picture or icon for a post without media, notice rows included", () => {
    for (const props of [{}, { notice: true }, { thumbnail: null }]) {
      const c = row(props);
      expect(cell(c)).toBeNull();
      expect(c.querySelector("img")).toBeNull();
      expect(c.querySelector("svg")).toBeNull();
      cleanup();
    }
  });
  it("puts one play mark on a video cover only, and drops it with a cover that cannot be loaded", () => {
    const mark = (c: HTMLElement) => c.querySelectorAll("[data-fan-post-play]");
    expect(mark(row({ thumbnail: photo }))).toHaveLength(0);
    cleanup();
    const c = row({ thumbnail: "/api/fan-posts/media/v?variant=thumbnail#video" });
    expect(mark(c)).toHaveLength(1);
    expect(mark(c)[0]).toHaveAttribute("aria-hidden", "true");
    fireEvent.error(c.querySelector("img")!);
    expect(cell(c)).toBeNull();
    expect(mark(c)).toHaveLength(0);
  });
  it("marks only the row being read, with the title link as the current page", () => {
    const read = row({ current: true });
    expect(read.querySelector("[data-fan-post-row]")).toHaveAttribute("data-current");
    expect(read.querySelector("a")).toHaveAttribute("aria-current", "page");
    cleanup();
    const other = row({});
    expect(other.querySelector("[data-fan-post-row]")).not.toHaveAttribute("data-current");
    expect(other.querySelector("a")).not.toHaveAttribute("aria-current");
  });
  it("removes the cell when the photo cannot be loaded (for example a 503)", () => {
    const c = row({ thumbnail: photo });
    fireEvent.error(c.querySelector("img")!);
    expect(cell(c)).toBeNull();
  });
  it("treats YouTube's 120px stand-in for a missing cover as no media", () => {
    const c = row({ thumbnail: "https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg" });
    const image = c.querySelector("img")!;
    Object.defineProperty(image, "naturalWidth", { value: 120 });
    fireEvent.load(image);
    expect(cell(c)).toBeNull();
  });
  it("draws link-only and emoji-only titles as they are", () => {
    for (const title of ["https://example.test/video/1?x=1", "❤️"]) {
      expect(row({ title }).querySelector("a")).toHaveTextContent(title);
      cleanup();
    }
  });
});

describe("post row info line alignment", () => {
  const css = readFileSync(join(__dirname, "fan-post-row.module.css"), "utf8");
  const [mobile, wide] = css.split("@media (min-width: 48rem)");
  it("starts the info line at the left edge of the title column on phones, notice rows included", () => {
    expect(mobile).toMatch(/\.meta \{[^}]*justify-content: flex-start;[^}]*text-align: left;/);
    expect(mobile).not.toMatch(/data-notice\][^{]*\.meta/);
  });
  it("narrows the four columns only for the compact variant (모임 Hot 목록): 88·112·48·56, gap 8", () => {
    expect(css).toMatch(/\[data-columns="compact"\] \.source \{ width: 88px; \}/);
    expect(css).toMatch(/\[data-columns="compact"\] \.authorCell \{ width: 112px; \}/);
    expect(css).toMatch(/\[data-columns="compact"\] \.time \{ width: 48px; \}/);
    expect(css).toMatch(/\[data-columns="compact"\] \.number \{ width: 56px; \}/);
    const { container } = render(<FanPostRow locale="ko" href="/x" title="t" columns="compact" />);
    expect(container.querySelector("[data-fan-post-row]")).toHaveAttribute("data-columns", "compact");
  });
  it("keeps the info line right-aligned in the one-line layout from 768px", () => {
    expect(wide).toMatch(/\.meta \{ justify-content: flex-end; text-align: right;/);
  });
  it("gives the page and author names fixed 132px columns that start at the same x on every row, with the full name in a tooltip", () => {
    expect(wide).toMatch(/\.source \{ flex: none; width: 132px;/);
    expect(wide).toMatch(/\.authorCell \{ flex: none; width: 132px; justify-content: flex-start;/);
    row({ source: { label: "아주 긴 팬페이지 이름", href: "/x" }, author: "긴작성자이름" });
    expect(screen.getByText("아주 긴 팬페이지 이름")).toHaveAttribute("title", "아주 긴 팬페이지 이름");
    expect(screen.getByText("긴작성자이름")).toHaveAttribute("title", "긴작성자이름");
  });
});

describe("compact board rows (사용자 2026-11-30)", () => {
  const css = readFileSync(join(__dirname, "fan-post-row.module.css"), "utf8");
  const [mobile, wide] = css.split("@media (min-width: 48rem)");
  const tagCss = readFileSync(join(__dirname, "fan-tag.module.css"), "utf8");
  it("draws the notice and artist labels in the small 11px, 18px-high tag", () => {
    const c = row({ notice: true, author: "엘리나", authorArtist: true });
    for (const tone of ["notice", "artist"]) expect(c.querySelector(`[data-fan-tag="${tone}"]`)?.className).toMatch(/sm/);
    expect(tagCss).toMatch(/\.tag\.sm \{ height: 18px;[^}]*font-size: var\(--fan-badge-compact-size\);/);
  });
  it("keeps rows short: 52px on phones and 44px from 768px, with a photo cell no taller than the text", () => {
    expect(mobile).toMatch(/\.row \{[^}]*min-height: 52px;\s*padding: var\(--space-1\) 0;/);
    expect(wide).toMatch(/\.row \{[^}]*min-height: 44px;/);
    expect(mobile).toMatch(/\.row > \.thumb \{ width: calc\(var\(--space-12\) \+ var\(--space-2\)\); \}/);
    expect(wide).toMatch(/\.row > \.thumb \{ width: var\(--space-12\); \}/);
  });
  it("owns its 16px left/right inside a list card, at higher specificity than `.row`, so CSS chunk order cannot zero it (FB-1221)", () => {
    expect(mobile).toMatch(/\[data-fan-surface-card\]\[data-appearance="list"\] \.row \{ padding-inline: var\(--space-4\); \}/);
    // 쓰는 곳이 행에 좌우 여백을 덧대던 선택자(`.rows > *` 등)는 다시 두지 않는다.
    for (const [file, patch] of [["features/groups/ui/creator-group-home.module.css", /\.rows > \* \{ padding-inline/], ["features/groups/ui/group-board.module.css", /\.list > \* > \* \{ padding-inline/], ["features/wave-volunteer/ui/wave-meeting.module.css", /\.newsRows > \* \{ padding-inline/], ["features/fan-posts/ui/post-board-list.module.css", /padding-inline/]] as const) {
      expect(readFileSync(join(__dirname, "../..", file), "utf8")).not.toMatch(patch);
    }
  });
  it("never wraps the info line, so a long name is cut instead of adding a line", () => {
    expect(mobile).not.toMatch(/flex-wrap: wrap/);
    expect(mobile).toMatch(/\.author \{[^}]*text-overflow: ellipsis;/);
  });
  it("gives the date a fixed column at both densities and draws its divider as that column's left line", () => {
    expect(mobile).toMatch(/\.time, \.number \{ font-variant-numeric: tabular-nums; \}/);
    expect(wide).toMatch(/\n  \.time \{ flex: none; width: 52px; text-align: left; \}/);
    expect(wide).toMatch(/\.meta > time::before, \.meta > \[data-edited-mark\]::before \{ content: none; \}/);
    expect(wide).toMatch(/\[data-density="home"\] \.meta > \* \+ \.time \{[^}]*border-left: 1px solid var\(--color-line\);/);
  });
  it("puts the author against the date column on boards without a page column", () => {
    expect(wide).toMatch(/\.authorCell:first-child \{ justify-content: flex-end; text-align: right; \}/);
    const c = row({ author: "A" });
    expect(c.querySelector("time")).toBeNull();
    expect(c.querySelector("[class*=meta]")!.firstElementChild!.className).toMatch(/authorCell/);
  });
  it("keeps the edited mark in front of the columns so the date does not move on that row", () => {
    expect(wide).toMatch(/\.meta > \[data-edited-mark\] \{ order: -1; \}/);
  });
});
