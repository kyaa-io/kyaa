import { useLayoutEffect, useState } from "react";
import { readOrCaptureTouch } from "@/features/analytics/client/early-raffle-landing";
import { enterCreatorPage } from "../domain/creator-first-visit";

/** The browser-only answer of `enterCreatorPage`, read before the paint that follows hydration. */
export function useCreatorFirstVisit(creatorPage: boolean, signedIn: boolean): boolean {
  const [first, setFirst] = useState(false);
  useLayoutEffect(() => {
    if (!creatorPage) return;
    setFirst(enterCreatorPage({
      signedIn,
      touchChannel: () => readOrCaptureTouch(window.location.pathname, new URLSearchParams(window.location.search))?.channel,
    }));
  }, [creatorPage, signedIn]);
  return creatorPage && !signedIn && first;
}
