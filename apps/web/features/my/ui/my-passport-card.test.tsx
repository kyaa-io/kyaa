import { readFileSync } from "node:fs";
import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetDukjilCatalogCache } from "@/features/dukjil/ui/dukjil-provider";
import { MyGuestPassportCard, PassportSwitcher } from "./my-passport-card";

const labels = { title: "내 패스포트", detail: "자세히 보기" };
const css = readFileSync("features/my/ui/my-passport-card.module.css", "utf8");

afterEach(() => { resetDukjilCatalogCache(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function card({ complete }: { complete: boolean }) {
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(complete);
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  const { container } = render(<MyGuestPassportCard locale="ko" labels={labels} />);
  return {
    cover: () => container.querySelector('img[src="/images/passport/passport-cover-closed.webp"]') as HTMLImageElement,
    coverSkeleton: () => container.querySelector('[class*="guestCoverSkeleton"]'),
    bookCells: () => container.querySelectorAll('[class*="guestBookSkeleton"] > span'),
  };
}

describe("guest passport card keeps its places while loading", () => {
  it.each(["load", "error"] as const)("holds the cover place with a skeleton until the picture settles (%s)", (event) => {
    const view = card({ complete: false });
    expect(view.coverSkeleton()).not.toBeNull();
    fireEvent[event](view.cover());
    expect(view.coverSkeleton()).toBeNull();
    // A failed picture keeps its place but must not show the browser's broken-image mark.
    expect(view.cover().closest("[data-cover]")).toHaveAttribute("data-cover", event === "load" ? "loaded" : "failed");
  });

  it.each([[800, "loaded"], [0, "failed"]] as const)("settles a picture that finished before the page code (naturalWidth %s)", (naturalWidth, state) => {
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(naturalWidth);
    const view = card({ complete: true });
    expect(view.coverSkeleton()).toBeNull();
    expect(view.cover().closest("[data-cover]")).toHaveAttribute("data-cover", state);
  });

  it("holds nine mission book cells while the public catalog is read", () => {
    expect(card({ complete: false }).bookCells()).toHaveLength(9);
  });

  // jsdom has no layout: the numbers that keep CLS at 0 are pinned here, and measured in a browser in the task evidence.
  it("sizes the picture frame and the book cells before any content arrives", () => {
    expect(css).toMatch(/\.guestScene > \[aria-hidden="true"\] \{ grid-template-columns:minmax\(0,1fr\); aspect-ratio:800 \/ 1067; \}/);
    expect(css).toMatch(/\.guestBookSkeleton \{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\); grid-auto-rows:136\.8px;/);
    expect(css).toMatch(/min-width:768px\) \{ \.guestBookSkeleton \{ grid-template-columns:repeat\(3,minmax\(0,1fr\)\); grid-auto-rows:138\.8px;/);
    expect(css).toMatch(/min-width:1024px\) \{ \.guestBookSkeleton \{ grid-template-columns:repeat\(5,minmax\(0,1fr\)\); \}/);
  });
});

describe("passport switcher keeps the keyboard focus across a switch that rebuilds it", () => {
  const creators = ["a", "b", "c"].map((slug) => ({ slug, name: `크리에이터 ${slug}`, image: `/${slug}.webp`, photos: {}, imagePosition: undefined }));
  const view = (index: number) => <PassportSwitcher creators={creators} index={index} labels={{ title: "내 패스포트", creators: "최애" }} onSelect={() => {}}><span /></PassportSwitcher>;

  it.each(["previous", "next"] as const)("returns the focus to the %s arrow of the new switcher", (control) => {
    const first = render(view(0));
    fireEvent.click(first.container.querySelector(`[data-switch="${control}"]`) as HTMLElement);
    first.unmount();
    const second = render(view(control === "next" ? 1 : 2));
    expect(second.container.querySelector(`[data-switch="${control}"]`)).toBe(document.activeElement);
  });

  it("leaves the focus alone when the switcher is built without a switch", () => {
    const { container } = render(view(0));
    expect(container.contains(document.activeElement)).toBe(false);
  });
});
