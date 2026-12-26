import type { ReactNode } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { MISSIONBOOK_NOTICE_SLUG } from "@/features/home/domain/missionbook-likes";
import { WAVE_VOLUNTEER_NOTICE_SLUG } from "@/features/wave-volunteer/domain";
import { parseAppLocale, toContentLocale } from "@/i18n/locales";
import { loadPublishedHomeNotice } from "@/server/home-notice/public-notice-lookup";
import { requestPathSegments } from "@/server/seo/request-path";
import { headers } from "next/headers";

/** Fixed pages under /notices; every other second segment is a notice slug. */
const FIXED_PAGES = new Set(["tier-guide"]);
/** The page sends these two to another screen before it reads anything. */
const REDIRECTED_NOTICES = new Set<string>([MISSIONBOOK_NOTICE_SLUG, WAVE_VOLUNTEER_NOTICE_SLUG]);

/**
 * loading.tsx puts the page in a Suspense boundary, and a notFound() thrown inside it comes after the first bytes, so an unknown
 * notice would answer 200. This layout sits above that boundary, so the same read (one per request, the page reuses it) happens
 * before anything is sent.
 */
export default async function NoticesLayout({ children }: { children: ReactNode }) {
  const [, slug] = await requestPathSegments();
  const appLocale = parseAppLocale((await headers()).get("x-byus-locale"));
  // The old mission-book address moves (308) to the guide before any byte is sent. (The wave round-2 notice stays with the page: its move depends on the `view` query.)
  if (slug === MISSIONBOOK_NOTICE_SLUG) permanentRedirect(`/guide/dukjil?locale=${appLocale}`);
  if (slug && !FIXED_PAGES.has(slug) && !REDIRECTED_NOTICES.has(slug)) {
    const locale = toContentLocale(appLocale);
    // A failed read is the page's to report (its error screen), not a 404.
    const notice = await loadPublishedHomeNotice(slug, locale).catch(() => undefined);
    if (notice === null) notFound();
  }
  return children;
}
