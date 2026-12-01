"use client";
import { useSyncExternalStore } from "react";

/** The home asks for the large pictures under the ranking only after the fan list is on screen, so they do not compete with it.
 * A list that never answers (or a home without the card) releases them after this long. */
export const HOME_RANKING_WAIT_MS = 4_000;

let arrived = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export function markHomeRankingArrived() {
  clearTimeout(timer);
  if (arrived) return;
  arrived = true;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!arrived && timer === undefined) timer = setTimeout(markHomeRankingArrived, HOME_RANKING_WAIT_MS);
  return () => { listeners.delete(listener); };
}

export function useHomeRankingArrived() {
  return useSyncExternalStore(subscribe, () => arrived, () => false);
}

export function resetHomeRankingArrivalForTest() {
  clearTimeout(timer);
  timer = undefined;
  arrived = false;
  listeners.clear();
}
