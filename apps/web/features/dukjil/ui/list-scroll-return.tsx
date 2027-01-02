"use client";

import { useLayoutEffect } from "react";

const userInputs = ["wheel", "touchstart", "pointerdown", "keydown"];

type Position = { path: string; y: number };

// Keep the position on the entry we are leaving. A new visit to the same URL
// must start normally, and Next's own router tree must survive the update.
function rememberListPosition(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin ||
      link.pathname === location.pathname) return;
  savePosition();
}

function savePosition() {
  if (location.hash) return;
  const listPosition: Position = { path: location.pathname + location.search, y: window.scrollY };
  try {
    history.replaceState({ ...history.state, listPosition }, "");
  } catch {
    // The browser can still restore normally if history writes are unavailable.
  }
}

// Also mount in loading.tsx so a short route fallback cannot clamp the first
// frame. Keep native restoration enabled for all other history entries.
export function ListScrollReturn({ loading = false }: { loading?: boolean }) {
  useLayoutEffect(() => {
    if (loading) return;
    // Forward has no click, and popstate already belongs to the destination.
    // Record a completed scroll, never the scroll caused by restoring this entry.
    const path = location.pathname + location.search;
    let userScrolled = false;
    const onInput = () => { userScrolled = true; };
    const onScrollEnd = () => {
      if (!userScrolled || location.pathname + location.search !== path) return;
      userScrolled = false;
      savePosition();
    };
    // The header and bottom tabs live outside main. Listen only while the
    // eligible list is mounted, including full-document departures on reload.
    for (const name of userInputs) window.addEventListener(name, onInput, { capture: true, passive: true });
    document.addEventListener("scrollend", onScrollEnd);
    document.addEventListener("click", rememberListPosition, true);
    window.addEventListener("beforeunload", savePosition);
    return () => {
      for (const name of userInputs) window.removeEventListener(name, onInput, true);
      document.removeEventListener("scrollend", onScrollEnd);
      document.removeEventListener("click", rememberListPosition, true);
      window.removeEventListener("beforeunload", savePosition);
    };
  }, [loading]);

  useLayoutEffect(() => {
    const saved: Position | undefined = history.state?.listPosition;
    if (!saved || location.hash || saved.path !== location.pathname + location.search ||
        !Number.isFinite(saved.y) || saved.y <= 0) return;

    // The fallback and the list can mount in separate commits. Hand the
    // position to the list unless the user takes control in the meantime.
    function consume() {
      const state = history.state;
      if (state?.listPosition !== saved) return;
      const next = { ...state };
      delete next.listPosition;
      try {
        history.replaceState(next, "");
      } catch {
        // History writes can be unavailable during navigation.
      }
    }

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
      if (!loading) consume();
    });

    const inputs = [...userInputs, "popstate", "pagehide"];
    const timeout = window.setTimeout(release, 5000);
    let released = false;
    function release(event?: Event) {
      if (released) return;
      released = true;
      if (event && event.type !== "popstate") consume();
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      for (const name of inputs) window.removeEventListener(name, release, true);
      root.style.minHeight = minHeight;
      root.style.overflowAnchor = overflowAnchor;
    }
    for (const name of inputs) window.addEventListener(name, release, { capture: true, passive: true });
    return release;
  }, [loading]);
  return null;
}
