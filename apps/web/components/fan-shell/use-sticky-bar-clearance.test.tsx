import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useStickyBarClearance } from "./use-sticky-bar-clearance";

const heights = new Map<string, number>();
let resizeCallbacks: Array<() => void> = [];

function Bar({ id, active = true }: { id: string; active?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useStickyBarClearance(ref, active);
  return <div ref={ref} data-testid={id} />;
}

const readVar = () => document.documentElement.style.getPropertyValue("--fan-sticky-bar-clearance");

describe("useStickyBarClearance", () => {
  beforeEach(() => {
    heights.clear();
    resizeCallbacks = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly cb: () => void) { resizeCallbacks.push(cb); }
      observe() {}
      disconnect() { resizeCallbacks = resizeCallbacks.filter((cb) => cb !== this.cb); }
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = heights.get(this.dataset.testid ?? "") ?? 0;
      return { height, width: 390, top: 0, left: 0, right: 390, bottom: height, x: 0, y: 0, toJSON() {} } as DOMRect;
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("publishes the bar height while it is mounted and clears it when it goes away", () => {
    heights.set("a", 60.4);
    const { unmount } = render(<Bar id="a" />);
    expect(readVar()).toBe("61px");
    expect(document.documentElement.hasAttribute("data-fan-sticky-bar")).toBe(true);
    unmount();
    expect(readVar()).toBe("");
    expect(document.documentElement.hasAttribute("data-fan-sticky-bar")).toBe(false);
  });

  it("follows a resize and keeps the tallest bar when there are several", () => {
    heights.set("a", 60); heights.set("b", 90);
    const first = render(<Bar id="a" />);
    const second = render(<Bar id="b" />);
    expect(readVar()).toBe("90px");
    second.unmount();
    expect(readVar()).toBe("60px");
    heights.set("a", 72);
    resizeCallbacks.forEach((cb) => cb());
    expect(readVar()).toBe("72px");
    first.unmount();
    expect(readVar()).toBe("");
  });

  it("leaves no clearance when the bar is not active", () => {
    heights.set("a", 60);
    render(<Bar id="a" active={false} />);
    expect(readVar()).toBe("");
  });
});

describe("fan shell sticky bar clearance rule", () => {
  const css = readFileSync(join(process.cwd(), "components/fan-shell/fan-app-shell.module.css"), "utf8");
  it("adds the space after the footer only while a bar publishes its height", () => {
    expect(css).toMatch(/:root\[data-fan-sticky-bar\] \.frame::after\s*\{[^}]*height:\s*var\(--fan-sticky-bar-clearance\)/);
  });
  it("adds the safe area from 1024px where the bar sits at the very bottom", () => {
    expect(css).toMatch(/@media \(min-width: 64rem\) \{\s*:root\[data-fan-sticky-bar\] \.frame::after\s*\{[^}]*env\(safe-area-inset-bottom\)/);
  });
});
