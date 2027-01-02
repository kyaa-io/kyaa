"use client";

import { useLayoutEffect } from "react";

const userInputs = ["wheel", "touchstart", "pointerdown", "keydown"];
const settleMs = 3000;
const giveUpMs = 30000;

type Position = { path: string; y: number; height?: number };

// Keep the position on its own history entry. A new visit to the same URL
// must start normally, and Next's own router tree must survive the update.
// Compare only the pathname: the entry keeps its place when the app drops
// ?locale from the address after the list has mounted.
function savePosition(path: string, y: number, height: number) {
  // An open dialog pins the body, which reports the scroll position as 0.
  if (location.hash || location.pathname !== path || document.body.style.position === "fixed") return;
  const listPosition: Position = { path, y, height };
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
    const path = location.pathname;
    const root = document.documentElement;
    const contentHeight = () => document.body.offsetHeight;
    const state: Position | undefined = history.state?.listPosition;
    const saved = state && !location.hash && state.path === path && Number.isFinite(state.y) && state.y > 0
      ? state : null;

    // The height the list had when it was left. Until it is back, a save must
    // not replace it with the height of a skeleton.
    let expectedHeight = saved?.height ?? 0;
    let pending: { y: number; timer: number } | null = null;
    const save = (y: number) => {
      window.clearTimeout(pending?.timer);
      pending = null;
      savePosition(path, y, Math.max(contentHeight(), expectedHeight));
    };
    const saveNow = () => save(window.scrollY);
    // Forward has no click, and popstate already belongs to the destination.
    const onScroll = () => {
      window.clearTimeout(pending?.timer);
      const y = window.scrollY;
      pending = { y, timer: window.setTimeout(() => save(y), 150) };
    };
    // The header and bottom tabs live outside main, so listen on the document.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin ||
          link.pathname === location.pathname) return;
      saveNow();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", saveNow);

    const release = saved ? hold(saved) : undefined;

    // Reserve the height until the list has grown back. Releasing on a fixed
    // delay drops a slow list to the end of its skeleton.
    function hold({ y, height = 0 }: Position) {
      const { minHeight, overflowAnchor } = root.style;
      const reserved = y + root.clientHeight;
      root.style.overflowAnchor = "none";
      root.style.minHeight = `${reserved}px`;
      const restore = () => window.scrollTo({ top: y, behavior: "instant" });
      restore();
      // Native history traversal can finish after the layout effect, using a
      // position shifted by content that loaded between the click and departure.
      const frame = window.requestAnimationFrame(() => { if (window.scrollY !== y) restore(); });

      let touched = false;
      let settle = 0;
      const check = () => {
        window.clearTimeout(settle);
        const current = contentHeight();
        if (current < reserved || (!touched && current < height)) return;
        if (touched) finish();
        else settle = window.setTimeout(finish, settleMs);
      };
      const onInput = () => {
        touched = true;
        window.cancelAnimationFrame(frame);
        check();
      };
      const observer = new ResizeObserver(check);
      const giveUp = window.setTimeout(finish, giveUpMs);
      function finish() {
        expectedHeight = 0;
        window.cancelAnimationFrame(frame);
        window.clearTimeout(settle);
        window.clearTimeout(giveUp);
        observer.disconnect();
        for (const name of userInputs) window.removeEventListener(name, onInput, true);
        root.style.minHeight = minHeight;
        root.style.overflowAnchor = overflowAnchor;
      }
      for (const name of userInputs) window.addEventListener(name, onInput, { capture: true, passive: true });
      observer.observe(document.body);
      check();
      return finish;
    }

    return () => {
      // The fallback can hand over to the list in the middle of a scroll.
      if (pending) save(pending.y);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", saveNow);
      release?.();
    };
  }, []);
  return null;
}
