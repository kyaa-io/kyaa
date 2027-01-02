"use client";

import { useLayoutEffect, type MouseEvent } from "react";

type Position = { path: string; y: number };

// Keep the position on the entry we are leaving. A new visit to the same URL
// must start normally, and Next's own router tree must survive the update.
export function rememberListPosition(event: MouseEvent<HTMLElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin ||
      link.pathname === location.pathname || location.hash) return;
  const listPosition: Position = { path: location.pathname + location.search, y: window.scrollY };
  try {
    history.replaceState({ ...history.state, listPosition }, "");
  } catch {
    // The browser can still restore normally if history writes are unavailable.
  }
}

// Also mount in loading.tsx so a short route fallback cannot clamp the first
// frame. Keep native restoration enabled for all other history entries.
export function ListScrollReturn() {
  useLayoutEffect(() => {
    const saved: Position | undefined = history.state?.listPosition;
    if (!saved || location.hash || saved.path !== location.pathname + location.search ||
        !Number.isFinite(saved.y) || saved.y <= 0) return;

    const root = document.documentElement;
    const { minHeight, overflowAnchor } = root.style;
    root.style.overflowAnchor = "none";
    root.style.minHeight = `${saved.y + root.clientHeight}px`;
    const restore = () => window.scrollTo({ top: saved.y, behavior: "instant" });
    restore();
    // Native history traversal can finish after the layout effect, using a
    // position shifted by content that loaded between the click and departure.
    const frame = window.requestAnimationFrame(() => {
      if (window.scrollY !== saved.y) restore();
    });

    const inputs = ["wheel", "touchstart", "pointerdown", "keydown", "popstate", "pagehide"];
    const timeout = window.setTimeout(release, 5000);
    let released = false;
    function release() {
      if (released) return;
      released = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      for (const name of inputs) window.removeEventListener(name, release, true);
      root.style.minHeight = minHeight;
      root.style.overflowAnchor = overflowAnchor;
    }
    for (const name of inputs) window.addEventListener(name, release, { capture: true, passive: true });
    return release;
  }, []);
  return null;
}
