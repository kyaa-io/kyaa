import { APP_LOCALES } from "@/i18n/locales";
import { signupEvent } from "@/features/benefit/domain/signup-event";
import type { MetadataRoute } from "next";
import { creatorSlugFromHomePath } from "@/features/creator/domain/creator-navigation";
import { CONTENT_SEO_LOCALES, canonicalUrl, isIndexableHomeNotice, isNoContentPath, isPrivatePath, isRehearsalPath, languageAlternates, type SeoLocale } from "./metadata";

/** Pages whose own text is written in every app language. */
export const TRANSLATED_PUBLIC_PATHS = ["/guide", "/guide/jjinfan", "/pages/us-fanmeetings", "/pages/creator-onboarding", "/pages/partners", "/pages/onchain"];
/** Pages whose main content is database content or a policy text, which exist in Korean and English. */
export const CONTENT_PUBLIC_PATHS = ["/", "/live", "/notices", "/events", "/about", "/privacy", "/terms", "/pricing", "/refund"];
export const STATIC_PUBLIC_PATHS = [...CONTENT_PUBLIC_PATHS, ...TRANSLATED_PUBLIC_PATHS];

const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";
const DYNAMIC_PUBLIC_PATH = new RegExp(`^(?:/live/${SLUG}|/notices/${SLUG}|/c/${SLUG}/raffles(?:/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)$`);

export function isPublicationPath(path: string): boolean {
  // The signup raffle is the one public page under the private /s prefix.
  return path === signupEvent.href || !isPrivatePath(path) && !isRehearsalPath(path) && (
    STATIC_PUBLIC_PATHS.includes(path) || path === "/celebrities" || path === "/pages/groups"
    || (!path.startsWith("/c/") && creatorSlugFromHomePath(path) !== null)
    || DYNAMIC_PUBLIC_PATH.test(path)
  );
}

/** A page's own last-change time, only when the database holds one. A value that is not a date or lies in the future is dropped:
 * Google ignores a lastmod it cannot trust, so no date is better than a wrong one. */
export function sitemapLastModified(value: string | null | undefined, now: number): string | undefined {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) && time <= now ? new Date(time).toISOString() : undefined;
}

export type SitemapContentPage = { path: string; locale: SeoLocale; lastModified?: string | null };

/** `directory` is the one creator directory address that renders: with pages and groups on, /celebrities only sends the reader to /pages/groups.
 * Static pages carry no lastModified: they have no change time in the database and the build time would be a false date. */
export function buildSitemap(content: readonly SitemapContentPage[], directory: "/pages/groups" | "/celebrities" = "/pages/groups", now: number = Date.now()): MetadataRoute.Sitemap {
  const paths = new Map<string, Map<SeoLocale, string | undefined>>();
  const all: SitemapContentPage[] = [
    ...[...CONTENT_PUBLIC_PATHS, directory].flatMap((path) => CONTENT_SEO_LOCALES.map((locale) => ({ path, locale }))),
    ...TRANSLATED_PUBLIC_PATHS.flatMap((path) => APP_LOCALES.map((locale) => ({ path, locale }))),
    ...content,
  ];
  for (const { path, locale, lastModified } of all) {
    if (!isPublicationPath(path) || isNoContentPath(path)) continue;
    if ((path === "/celebrities" || path === "/pages/groups") && path !== directory) continue;
    if (path.startsWith("/notices/") && !isIndexableHomeNotice(path.slice("/notices/".length))) continue;
    const locales = paths.get(path) ?? new Map<SeoLocale, string | undefined>();
    const modified = sitemapLastModified(lastModified, now);
    const known = locales.get(locale);
    // The same address listed twice keeps the later change.
    locales.set(locale, modified && (!known || modified > known) ? modified : known);
    paths.set(path, locales);
  }
  return [...paths].flatMap(([path, available]) => {
    const locales = [...available.keys()].sort() as SeoLocale[];
    // Google expects an entry for every genuine translation, with the same alternate set.
    return locales.map((locale) => {
      const lastModified = available.get(locale);
      return { url: canonicalUrl(path, locale), ...(lastModified ? { lastModified } : {}), alternates: { languages: languageAlternates(path, locales) } };
    });
  });
}
