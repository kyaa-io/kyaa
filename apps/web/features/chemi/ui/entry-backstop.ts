"use client";

import { useEffect } from "react";

/** history.state key: "base" is the entry laid under a direct visit, "top" the page itself. */
const MARK = "chemiEntry";

type NavigationLike = { currentEntry?: { index: number } | null };

/** True when nothing of kyaa is behind this page in the tab (opened from a link, a new tab or a bookmark). */
export function enteredDirectly() {
  const navigation = (window as Window & { navigation?: NavigationLike }).navigation;
  if (navigation?.currentEntry) return navigation.currentEntry.index === 0;
  // Without the Navigation API: the document was loaded at this address and not from another kyaa page.
  const loaded = performance.getEntriesByType("navigation")[0];
  const loadedHere = !loaded || new URL(loaded.name).pathname === location.pathname;
  let fromKyaa = false;
  try { fromKyaa = new URL(document.referrer).origin === location.origin; } catch { /* no referrer */ }
  return loadedHere && !fromKyaa;
}

/**
 * A game opened directly has no kyaa page behind it, so the browser's back button would leave kyaa.
 * This lays one entry under the page; going back to it opens `fallback` (the chemi tab) in its place.
 */
export function useEntryBackstop(fallback: string) {
  useEffect(() => {
    // Seed once per visit; the listener is always on because the router may rewrite the top entry's state.
    if (history.state?.[MARK] !== "top" && enteredDirectly()) {
      history.replaceState({ ...history.state, [MARK]: "base" }, "");
      history.pushState({ ...history.state, [MARK]: "top" }, "", location.href);
    }
    const onPop = () => { if (history.state?.[MARK] === "base") location.replace(fallback); };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, [fallback]);
}
