import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { readPopupStampTour } from "@/server/popup-stamp/public-tour";
import { requestPathSegments } from "@/server/seo/request-path";

/**
 * loading.tsx puts every page below /events in a Suspense boundary, and a notFound() thrown inside it comes after the first bytes,
 * so a pop-up stamp tour that does not exist (or the donation vote while it is switched off) would answer 200. This layout sits above that boundary: the same read (one per
 * request, the page reuses it) happens before anything is sent.
 */
export default async function EventsLayout({ children }: { children: ReactNode }) {
  const [, section, slug] = await requestPathSegments();
  if (section === "donation-vote" && process.env.DONATION_VOTE_ENABLED !== "true") notFound();
  if (section === "popup" && slug) {
    // A failed read is the page's to report, not a 404.
    const tour = await readPopupStampTour(slug).catch(() => undefined);
    if (tour === null) notFound();
  }
  return children;
}
