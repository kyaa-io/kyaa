"use client";
import { useSyncExternalStore } from "react";

const never = () => () => {};

/** false on the server and while the page takes over server-drawn HTML; true afterwards, and at once for parts drawn only in the browser. */
export function useHydrated() {
  return useSyncExternalStore(never, () => true, () => false);
}
