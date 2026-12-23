import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANCHOR_SETTLE_MS, useAnchorSettle } from "./use-anchor-settle";

// 2026-12-24 production: after the browser scrolled to #comments, content above shrank by about 60 px and the comment box slid under the header.
describe("useAnchorSettle", () => {
  let resize: () => void;
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    scrollIntoView.mockClear();
    class FakeObserver { constructor(callback: () => void) { resize = callback; } observe() {} disconnect() { resize = () => {}; } }
    vi.stubGlobal("ResizeObserver", FakeObserver);
    document.body.innerHTML = '<section id="comments"></section>';
    document.getElementById("comments")!.scrollIntoView = scrollIntoView;
    window.history.replaceState(null, "", "/events/popup/x#comments");
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

  it("aligns the anchor again each time the page changes size", () => {
    renderHook(() => useAnchorSettle("comments"));
    resize(); resize();
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });

  it.each(["wheel", "touchstart", "pointerdown", "keydown"])("lets go once the person takes over (%s)", (type) => {
    renderHook(() => useAnchorSettle("comments"));
    window.dispatchEvent(new Event(type));
    resize();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("lets go after the settle time", () => {
    renderHook(() => useAnchorSettle("comments"));
    vi.advanceTimersByTime(ANCHOR_SETTLE_MS);
    resize();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("does nothing when the page was not opened at that anchor", () => {
    window.history.replaceState(null, "", "/events/popup/x");
    renderHook(() => useAnchorSettle("comments"));
    resize();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
