"use client";

export const userInputs = ["wheel", "touchstart", "pointerdown", "keydown"];

export type ListPosition = { path: string; y: number; height?: number };

// The position of the history entry the browser has just returned to. Next can
// rewrite that entry without our key before the list mounts, so read it at
// popstate, in the root layout, before the router renders anything.
let visit: ListPosition | null = null;

const read = () => { visit = history.state?.listPosition ?? null; };
const forget = () => { visit = null; };

if (typeof window !== "undefined") {
  // Back can be pressed before this module runs, while the page still loads.
  read();
  window.addEventListener("popstate", read, true);
  // The user has taken over, or the app has opened a new visit.
  for (const name of userInputs) window.addEventListener(name, forget, { capture: true, passive: true });
  const push = history.pushState;
  history.pushState = function pushState(...args) {
    forget();
    push.apply(this, args);
  };
}

/** Gives the position away once. It belongs to the current history entry only. */
export function takeListVisit() {
  const taken = visit;
  forget();
  return taken;
}

/** Mount in the root layout, so the position is kept before any list loads. */
export function ListVisit() {
  return null;
}
