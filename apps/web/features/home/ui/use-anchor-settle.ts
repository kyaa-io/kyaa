"use client";
import { useEffect } from "react";

/** How long after the page opened at its `#id` the anchor is held in place while the content above it still changes size. */
export const ANCHOR_SETTLE_MS = 6_000;
const TAKEN_OVER_BY = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Opened at `#id` (back from sign-in, a "댓글" link), the browser scrolls there once, and then the content above still changes size:
 * the signed-out code row of the pop-up check-in form goes away when sign-in is known, the form turns into "all stamped", lists finish
 * loading. The page scrolled by the browser keeps its offset while everything above shrinks, so the target slides up under the fixed
 * header (2026-12-24 production: the comment box and its title 60 px under the header). Until the person scrolls, touches or types, or
 * ANCHOR_SETTLE_MS has passed, the anchor is aligned again whenever the page changes size. scroll-margin-top keeps it below the header.
 */
export function useAnchorSettle(id: string): void {
  useEffect(() => {
    if (window.location.hash !== `#${id}`) return;
    const target = document.getElementById(id);
    if (!target) return;
    const align = () => target.scrollIntoView({ block: "start" });
    const observer = new ResizeObserver(align);
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      for (const type of TAKEN_OVER_BY) window.removeEventListener(type, stop);
    };
    const timer = setTimeout(stop, ANCHOR_SETTLE_MS);
    for (const type of TAKEN_OVER_BY) window.addEventListener(type, stop, { passive: true, once: true });
    observer.observe(document.body);
    return stop;
  }, [id]);
}
