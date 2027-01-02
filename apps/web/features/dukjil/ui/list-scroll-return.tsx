"use client";

import { useLayoutEffect } from "react";
import { takeListVisit, userInputs, type ListPosition } from "./list-visit";

const settleMs = 3000;
const quietMs = 500;
const giveUpMs = 30000;

// Keep the position on its own history entry. A new visit to the same URL
// must start normally, and Next's own router tree must survive the update.
// Compare only the pathname: the entry keeps its place when the app drops
// ?locale from the address after the list has mounted.
function savePosition(path: string, y: number, height: number) {
  // An open dialog pins the body, which reports the scroll position as 0.
  if (location.hash || location.pathname !== path || document.body.style.position === "fixed") return;
  const listPosition: ListPosition = { path, y, height };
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
    const kept = takeListVisit();
    const state: ListPosition | null = history.state?.listPosition ?? kept;
    const saved = state && !location.hash && state.path === path && Number.isFinite(state.y) && state.y > 0
      ? state : null;
    // Give the key back to the entry, for the list that follows a loading route.
    if (saved && saved === kept) savePosition(path, saved.y, saved.height ?? 0);

    // The height the list had when it was left. Until it is back, a save must
    // not replace it with the height of a skeleton.
    let expectedHeight = saved?.height ?? 0;
    // Where the page ended up when its list came back too short to reach the
    // saved position. The user did not choose it, so it must not be saved.
    let clamped: number | null = null;
    let pending: { y: number; timer: number } | null = null;
    const save = (y: number) => {
      window.clearTimeout(pending?.timer);
      pending = null;
      const current = contentHeight();
      const keep = saved && y === clamped && current < saved.y + root.clientHeight;
      if (keep) savePosition(path, saved.y, Math.max(current, saved.height ?? 0));
      else savePosition(path, y, Math.max(current, expectedHeight));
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
    // delay drops a slow list to the end of its skeleton. A list that finished
    // loading shorter than before, or a user who takes over, ends the
    // reservation at once: nobody may be left below the end of the page.
    function hold({ y, height = 0 }: ListPosition) {
      const { minHeight, overflowAnchor } = root.style;
      const reserved = y + root.clientHeight;
      root.style.overflowAnchor = "none";
      root.style.minHeight = `${reserved}px`;
      const restore = () => window.scrollTo({ top: y, behavior: "instant" });
      restore();
      // Native history traversal can finish after the layout effect, using a
      // position shifted by content that loaded between the click and departure.
      const frame = window.requestAnimationFrame(() => { if (window.scrollY !== y) restore(); });

      const isLoading = () => document.body.querySelector('[aria-busy="true"]') !== null;
      let loading = isLoading();
      let timer = 0;
      const check = () => {
        window.clearTimeout(timer);
        const current = contentHeight();
        if (current < reserved) {
          if (!loading && clamped === null) timer = window.setTimeout(showEnd, quietMs);
          return;
        }
        // A section without a skeleton can still arrive after showEnd.
        if (clamped !== null) {
          clamped = null;
          restore();
        }
        if (current >= height) timer = window.setTimeout(finish, settleMs);
      };
      // The browser moves the page to its real end once the height is gone.
      function showEnd() {
        window.cancelAnimationFrame(frame);
        root.style.minHeight = minHeight;
        if (window.scrollY < y) clamped = window.scrollY;
      }
      const onInput = () => {
        finish();
        if (contentHeight() < reserved) showEnd();
      };
      const resize = new ResizeObserver(check);
      const busy = new MutationObserver(() => {
        if (isLoading() === loading) return;
        loading = !loading;
        check();
      });
      const giveUp = window.setTimeout(finish, giveUpMs);
      function finish() {
        expectedHeight = 0;
        window.cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        window.clearTimeout(giveUp);
        resize.disconnect();
        busy.disconnect();
        for (const name of userInputs) window.removeEventListener(name, onInput, true);
        root.style.minHeight = minHeight;
        root.style.overflowAnchor = overflowAnchor;
      }
      for (const name of userInputs) window.addEventListener(name, onInput, { capture: true, passive: true });
      resize.observe(document.body);
      busy.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-busy"] });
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
