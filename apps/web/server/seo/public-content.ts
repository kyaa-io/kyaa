import { toContentLocale } from "@/i18n/locales";
import "server-only";
import { cache } from "react";
import { createPublishedContentRepositoryFromEnvironment } from "@/server/content/published-content-repository";
import { createLiveEventRepositoryFromEnvironment } from "@/server/g3/live-event-repository";
import { isRehearsalPath, type SeoLocale } from "@/seo/metadata";
import { concertStructuredData, creatorEntityType } from "@/seo/structured-data";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { scheduleSchema } from "@/features/schedules/domain/participation";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { createRaffleDependencies } from "@/server/raffle/raffle-dependencies";
import { createBenefitRepositoryFromEnvironment } from "@/server/g4/benefit-repository";
import { loadServerEnv } from "@/server/config/env";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { readUnverifiedCreators } from "@/server/rankings/unlisted-creators";

// Request-scoped only: anonymous content is shared between metadata and page,
// never between users or across a publication change.
export const loadSeoCreator = cache(async (slug: string, locale: SeoLocale) => {
  const creator = await createPublishedContentRepositoryFromEnvironment().findBySlug(toContentLocale(locale), slug);
  if (!creator) return creator;
  const unverified = (await readUnverifiedCreators()).slugs.has(creator.slug);
  return { ...creator, name: creatorName(creator.slug, locale, creator.name), ...(unverified ? { unverified } : {}) };
});

const loadUnlistedSlugs = cache(async () => createPublishedContentRepositoryFromEnvironment().listUnlistedSlugs());

/** Whether a creator's page, LIVE and concerts may carry structured data: the pages the public directory and sitemap offer
 * (list_unlisted_creator_slugs, the same read as the sitemap), minus the Wave event page, rehearsal pages and pages without
 * the kyaa official mark. Underground idol pages are on hold (user 11/30). A failed read leaves the data out. */
export async function offersCreatorStructuredData(creator: { slug: string; roles: readonly string[]; unverified?: boolean }): Promise<boolean> {
  if (creator.slug === WAVE_FANPAGE_SLUG || creator.unverified || creator.roles.includes("underground_idol")) return false;
  if (isRehearsalPath(creatorHomeHref(creator.slug))) return false;
  try { return !(await loadUnlistedSlugs()).has(creator.slug); }
  catch { return false; }
}

/** The performer named in a LIVE or concert Event, or null when that creator's pages carry no structured data. */
export async function loadStructuredDataPerformer(slug: string, locale: SeoLocale) {
  const creator = await loadSeoCreator(slug, locale).catch(() => null);
  if (!creator || !await offersCreatorStructuredData(creator)) return null;
  return { name: creator.name, slug: creator.slug, type: creatorEntityType(creator) };
}

/** The concert Event of a schedule page, read as a signed-out visitor. Anything not public, not a concert or unreadable gives null;
 * the page itself keeps its own loading and not-found handling. */
export const loadSeoConcert = cache(async (scheduleId: string, locale: SeoLocale) => {
  const contentLocale = toContentLocale(locale);
  try {
    const schedule = scheduleSchema.parse(await createFanpageDependencies().rpc("fan_web_get_schedule", {
      p_app_user_id: null, p_schedule_id: scheduleId, p_locale: contentLocale,
    }));
    if (schedule.kind !== "concert") return null;
    const performer = await loadStructuredDataPerformer(schedule.celebritySlug, locale);
    return performer && concertStructuredData({
      scheduleId, locale: contentLocale, title: schedule.title, description: schedule.description,
      startsAt: schedule.startsAt, endsAt: schedule.endsAt, cancelled: schedule.status === "cancelled",
      venue: schedule.location, performer,
    });
  } catch { return null; }
});

export const loadSeoRaffles = cache(async (slug: string, locale: SeoLocale) =>
  createRaffleDependencies().list({ celebritySlug: slug, locale: toContentLocale(locale), now: new Date() }));

export const loadSeoBenefit = cache(async (benefitId: string, locale: SeoLocale) => {
  const environment = loadServerEnv();
  return createBenefitRepositoryFromEnvironment({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY })
    .find({ benefitId, locale: toContentLocale(locale), appUserId: null, now: new Date() });
});

export const loadSeoLive = cache(async (slug: string, locale: SeoLocale) => {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if ((!url || !serviceRoleKey) && (!process.env.POSTGREST_URL || !process.env.POSTGREST_SERVICE_TOKEN)) throw new Error("Public LIVE is not configured");
  return createLiveEventRepositoryFromEnvironment({ url, serviceRoleKey })
    .findPublishedBySlug({ slug, locale: toContentLocale(locale), appUserId: null, now: new Date() });
});
