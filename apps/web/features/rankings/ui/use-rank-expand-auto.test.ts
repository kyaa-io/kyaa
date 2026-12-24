// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RANK_AUTO_STEP_MS, useRankExpand } from "./use-rank-expand";

const keys = ["a", "b", "c"];
const setReducedMotion = (reduce: boolean) => {
  const matchMedia = (query: string) => ({ matches: reduce && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false });
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: matchMedia });
};
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("useRankExpand auto cycle", () => {
  beforeEach(() => { vi.useFakeTimers(); setReducedMotion(false); });
  afterEach(() => { vi.useRealTimers(); });

  it("opens the first row at once, then moves one row every step and wraps to the first", () => {
    const { result } = renderHook(() => useRankExpand({ keys }));
    expect(result.current.openKey).toBe("a");
    expect(result.current.autoOpen).toBe(true);
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("b");
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("c");
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("a");
  });

  it("waits the shifted first delay once, then keeps full steps (also on the lap back to the first row)", () => {
    const { result } = renderHook(() => useRankExpand({ keys, firstDelayMs: RANK_AUTO_STEP_MS * 1.5 }));
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("a");
    advance(RANK_AUTO_STEP_MS * 0.5);
    expect(result.current.openKey).toBe("b");
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("c");
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("a");
    advance(RANK_AUTO_STEP_MS - 1);
    expect(result.current.openKey).toBe("a");
    advance(1);
    expect(result.current.openKey).toBe("b");
  });

  it("stops for good once the reader taps a row, and the reader's choice stays", () => {
    const { result } = renderHook(() => useRankExpand({ keys }));
    act(() => result.current.toggle("c"));
    expect(result.current.openKey).toBe("c");
    expect(result.current.autoOpen).toBe(false);
    advance(RANK_AUTO_STEP_MS * 5);
    expect(result.current.openKey).toBe("c");
    act(() => result.current.toggle("c"));
    expect(result.current.openKey).toBeNull();
    advance(RANK_AUTO_STEP_MS * 5);
    expect(result.current.openKey).toBeNull();
  });

  it("tapping the row the cycle has open closes it and stops the cycle", () => {
    const { result } = renderHook(() => useRankExpand({ keys }));
    advance(RANK_AUTO_STEP_MS);
    act(() => result.current.toggle("b"));
    expect(result.current.openKey).toBeNull();
    advance(RANK_AUTO_STEP_MS * 3);
    expect(result.current.openKey).toBeNull();
  });

  it("waits while a mouse is over the list or focus is inside it, and goes on afterwards; touch does not hold", () => {
    const { result } = renderHook(() => useRankExpand({ keys }));
    act(() => result.current.holdProps.onPointerEnter?.({ pointerType: "touch" }));
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("b");
    act(() => result.current.holdProps.onPointerEnter?.({ pointerType: "mouse" }));
    advance(RANK_AUTO_STEP_MS * 4);
    expect(result.current.openKey).toBe("b");
    act(() => result.current.holdProps.onPointerLeave?.({ pointerType: "mouse" }));
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("c");
    act(() => result.current.holdProps.onFocus?.());
    advance(RANK_AUTO_STEP_MS * 4);
    expect(result.current.openKey).toBe("c");
    act(() => result.current.holdProps.onBlur?.());
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("a");
  });

  it("waits while the tab is hidden", () => {
    const { result } = renderHook(() => useRankExpand({ keys }));
    let state: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    advance(RANK_AUTO_STEP_MS * 3);
    expect(result.current.openKey).toBe("a");
    state = "visible";
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("b");
  });

  it("keeps only the first row open under reduced motion", () => {
    setReducedMotion(true);
    const { result } = renderHook(() => useRankExpand({ keys }));
    advance(RANK_AUTO_STEP_MS * 5);
    expect(result.current.openKey).toBe("a");
    act(() => result.current.toggle("b"));
    expect(result.current.openKey).toBe("b");
  });

  it("does not cycle one row or no rows, and starts over when the rows change", () => {
    const one = renderHook(() => useRankExpand({ keys: ["a"] }));
    advance(RANK_AUTO_STEP_MS * 3);
    expect(one.result.current.openKey).toBe("a");
    const none = renderHook(() => useRankExpand({ keys: [] }));
    expect(none.result.current.openKey).toBeNull();
    const { result, rerender } = renderHook(({ list }: { list: string[] }) => useRankExpand({ keys: list }), { initialProps: { list: keys } });
    advance(RANK_AUTO_STEP_MS);
    expect(result.current.openKey).toBe("b");
    rerender({ list: ["x", "y"] });
    expect(result.current.openKey).toBe("x");
  });

  it("without auto it never opens a row by itself", () => {
    const { result } = renderHook(() => useRankExpand());
    advance(RANK_AUTO_STEP_MS * 3);
    expect(result.current.openKey).toBeNull();
    expect(result.current.holdProps).toEqual({});
  });
});
