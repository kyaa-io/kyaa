import type { ReactNode } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { uuid } from "@/features/schedules/domain/participation";
import { parseAppLocale } from "@/i18n/locales";
import { requestPathSegments } from "@/server/seo/request-path";
import { loadSeoLive } from "@/server/seo/public-content";

/** Fixed pages under /live; every other second segment is a LIVE event slug. */
const FIXED_PAGES = new Set(["calendar"]);

/**
 * loading.tsx puts every page below /live in a Suspense boundary, and a notFound() thrown inside it comes after the first bytes,
 * so an address that names no LIVE (or a schedule id that cannot exist) would answer 200. This layout sits above that boundary:
 * the same read (one per request, the page reuses it) happens before anything is sent.
 */
export default async function LiveLayout({ children }: { children: ReactNode }) {
  const [, first, second, scheduleId] = await requestPathSegments();
  if (first === "calendar") {
    if (second === "schedules" && scheduleId && !uuid.safeParse(scheduleId).success) notFound();
  } else if (first && !FIXED_PAGES.has(first)) {
    const locale = parseAppLocale((await headers()).get("x-byus-locale"));
    // A failed read is the page's to report, not a 404.
    const live = await loadSeoLive(first, locale).catch(() => undefined);
    if (live === null) notFound();
  }
  return children;
}
