import { useLayoutEffect, useState } from "react";
import { readOrCaptureTouch } from "@/features/analytics/client/early-raffle-landing";
import { enterCreatorPage } from "../domain/creator-first-visit";

/** `pending`: the server drew the large like's place for a signed-out browser and the pre-paint mark on `<html>` decides whether it shows. */
export type CreatorFirstLike = "no" | "pending" | "yes";

/**
 * The browser-only answer of `enterCreatorPage`, read before the paint that follows hydration.
 * `candidate`: the server saw no sign-in cookie, so its HTML holds the place and the pre-paint script has already answered.
 */
export function useCreatorFirstVisit(creatorPage: boolean, signedIn: boolean, candidate: boolean): CreatorFirstLike {
  // Without the server's place there is nothing to hold: the answer starts as no, as it did before the place existed.
  const [first, setFirst] = useState<boolean | null>(candidate ? null : false);
  useLayoutEffect(() => {
    if (!creatorPage) return;
    setFirst(enterCreatorPage({
      signedIn,
      touchChannel: () => readOrCaptureTouch(window.location.pathname, new URLSearchParams(window.location.search))?.channel,
    }));
  }, [creatorPage, signedIn]);
  if (!creatorPage || signedIn) return "no";
  if (first === null) return "pending";
  return first ? "yes" : "no";
}
