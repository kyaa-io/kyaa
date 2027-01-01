"use client";

import { useSyncExternalStore } from "react";

const subscribeNever = () => () => {};

/**
 * The pre-paint script of `creatorFirstLikePrepaintScript`, in the server HTML only. A navigation inside the app renders
 * nothing here: React does not run a script it creates in the browser, and the page's layout effect answers before that paint.
 */
export function CreatorFirstLikePrepaint({ script }: { script: string }) {
  const inServerHtml = useSyncExternalStore(subscribeNever, () => false, () => true);
  return inServerHtml ? <script dangerouslySetInnerHTML={{ __html: script }} /> : null;
}
