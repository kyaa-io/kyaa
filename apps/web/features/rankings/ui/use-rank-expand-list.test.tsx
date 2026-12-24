// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RANK_AUTO_STEP_MS, useRankExpand } from "./use-rank-expand";

/** The hook with a real list element attached, which the renderHook tests do not have: the off-screen watcher and the reserved height only exist then. */
const ROW_HEIGHT = 40;
let openKey: string | null = null;
let toggle: (key: string) => void = () => {};
function List({ rows }: { rows: number }) {
  const keys = Array.from({ length: rows }, (_, i) => `row-${i}`);
  const expand = useRankExpand({ keys: keys.slice(0, 5) });
  openKey = expand.openKey;
  toggle = expand.toggle;
  return <ol ref={expand.listRef} {...expand.holdProps}>{keys.map((key) => <li key={key} data-open={key === expand.openKey || undefined}>{key}</li>)}</ol>;
}

type Observed = { callback: IntersectionObserverCallback; target: Element | null; disconnected: boolean };
let observers: Observed[] = [];
const intersect = (isIntersecting: boolean) => act(() => {
  const live = observers.filter((observed) => !observed.disconnected).at(-1)!;
  live.callback([{ isIntersecting, target: live.target! } as IntersectionObserverEntry], {} as IntersectionObserver);
});
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("useRankExpand with a list element", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    observers = [];
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }) });
    class FakeObserver {
      private record: Observed;
      constructor(callback: IntersectionObserverCallback) { this.record = { callback, target: null, disconnected: false }; observers.push(this.record); }
      observe(target: Element) { this.record.target = target; }
      unobserve() {}
      disconnect() { this.record.disconnected = true; }
      takeRecords() { return []; }
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    // jsdom has no layout: the list is as tall as its rows, so the reserved height can be told apart.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      // The second row is the one with a line more when it is open (as a row with platforms is).
      const taller = this.querySelector('li[data-open]')?.textContent === "row-1" ? ROW_HEIGHT : 0;
      const height = this.tagName === "OL" ? this.childElementCount * ROW_HEIGHT + taller : 0;
      return { height, width: 0, top: 0, left: 0, right: 0, bottom: height, x: 0, y: 0, toJSON() {} } as DOMRect;
    });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("watches the list element, waits while it is off screen and goes on when it is back", () => {
    render(<List rows={5} />);
    expect(observers).toHaveLength(1);
    expect(observers[0]!.target?.tagName).toBe("OL");
    expect(openKey).toBe("row-0");
    intersect(false);
    advance(RANK_AUTO_STEP_MS * 4);
    expect(openKey).toBe("row-0");
    intersect(true);
    advance(RANK_AUTO_STEP_MS);
    expect(openKey).toBe("row-1");
  });

  it("stays still when the list leaves the screen in the middle of a step, and takes a full step after it is back", () => {
    render(<List rows={5} />);
    advance(RANK_AUTO_STEP_MS - 1000);
    intersect(false);
    advance(RANK_AUTO_STEP_MS * 3);
    expect(openKey).toBe("row-0");
    intersect(true);
    advance(RANK_AUTO_STEP_MS - 1);
    expect(openKey).toBe("row-0");
    advance(1);
    expect(openKey).toBe("row-1");
  });

  it("a hidden tab keeps it still even when the list is on screen, and an off-screen list stays still when the tab comes back", () => {
    render(<List rows={5} />);
    let state: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    intersect(false);
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    state = "visible";
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    advance(RANK_AUTO_STEP_MS * 3);
    expect(openKey).toBe("row-0");
    intersect(true);
    advance(RANK_AUTO_STEP_MS);
    expect(openKey).toBe("row-1");
  });

  it("lets go of the watcher when the list is unmounted", () => {
    const { unmount } = render(<List rows={5} />);
    unmount();
    expect(observers.every((observed) => observed.disconnected)).toBe(true);
  });

  it("keeps the height of ten rows while they show, and gives it back at once when the list is folded to five", () => {
    const { container, rerender } = render(<List rows={5} />);
    const list = container.querySelector("ol")!;
    expect(list.style.minHeight).toBe(`${5 * ROW_HEIGHT}px`);
    rerender(<List rows={10} />);
    expect(list.style.minHeight).toBe(`${10 * ROW_HEIGHT}px`);
    advance(RANK_AUTO_STEP_MS);
    expect(openKey).toBe("row-1");
    expect(list.style.minHeight).toBe(`${10 * ROW_HEIGHT + ROW_HEIGHT}px`);
    rerender(<List rows={5} />);
    expect(list.style.minHeight).toBe(`${5 * ROW_HEIGHT + ROW_HEIGHT}px`);
  });

  it("after fold-back the five rows keep the height they had before, so the lap is not learned again", () => {
    const { container, rerender } = render(<List rows={5} />);
    const list = container.querySelector("ol")!;
    advance(RANK_AUTO_STEP_MS); // the taller row is open: five rows + one line
    const tallest = `${5 * ROW_HEIGHT + ROW_HEIGHT}px`;
    expect(list.style.minHeight).toBe(tallest);
    rerender(<List rows={10} />);
    for (let i = 0; i < 3; i++) advance(RANK_AUTO_STEP_MS);
    expect(openKey).toBe("row-4");
    rerender(<List rows={5} />);
    expect(list.style.minHeight).toBe(tallest);
    for (let i = 0; i < 2; i++) advance(RANK_AUTO_STEP_MS); // row-4 → row-0 → row-1 again
    expect(openKey).toBe("row-1");
    expect(list.style.minHeight).toBe(tallest);
  });

  it("lets go of the reserved height when the reader taps a row", () => {
    const { container } = render(<List rows={5} />);
    const list = container.querySelector("ol")!;
    expect(list.style.minHeight).not.toBe("");
    act(() => toggle("row-2"));
    expect(list.style.minHeight).toBe("");
  });
});
