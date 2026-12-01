import "server-only";
import { createShortSharedCache } from "../cache/short-shared-cache";
import { createSharedPublicResponses } from "../cache/shared-public-response";

/**
 * The public reads of the home page (banners, slot banners, notices, shorts; the gallery pool caches itself in its repository) are the same for every visitor of a locale.
 * The home renders on every request, so without this each request read all of them from the database: on 12/02 06:10~06:28 a steady
 * 2 home requests a second held the production database at 99% CPU for 18 minutes. Here one task reads each at most once per
 * `HOME_PUBLIC_TTL_MS`, shares a read in progress, and keeps showing the last good answer while the database fails or is slow.
 */
export const HOME_PUBLIC_TTL_MS = 30_000;
/** How long a last good answer may stand in for a read that fails or is slow. */
export const HOME_PUBLIC_STALE_MS = 15 * 60_000;
/** A read slower than this answers with the last good value (when there is one); the read itself keeps going. */
export const HOME_PUBLIC_SLOW_MS = 2_500;
/** After a failed read, the key waits this long before the database is asked again. */
export const HOME_PUBLIC_FAILURE_COOLDOWN_MS = 5_000;

export type HomePublicRead = "homeBanners" | "homeSlots" | "homeNotices" | "homeShorts";

const cache = createShortSharedCache<unknown>({
  ttlMs: HOME_PUBLIC_TTL_MS,
  staleMs: HOME_PUBLIC_STALE_MS,
  slowMs: HOME_PUBLIC_SLOW_MS,
  failureCooldownMs: HOME_PUBLIC_FAILURE_COOLDOWN_MS,
  maxEntries: 32,
});

/** `variant` carries anything besides the locale that changes the answer (a server flag), so two answers never share a key. */
export function readHomePublic<T>(name: HomePublicRead, locale: string, variant: string, load: () => Promise<T>): Promise<T> {
  return cache.read(`${name}:${locale}:${variant}`, load) as Promise<T>;
}

export function clearHomePublicReads() {
  cache.clear();
  sharedHomeRankingAnswers.clear();
  sharedBannerSlotAnswers.clear();
}

const publicAnswerOptions = { ttlMs: HOME_PUBLIC_TTL_MS, staleMs: HOME_PUBLIC_STALE_MS, slowMs: HOME_PUBLIC_SLOW_MS, failureCooldownMs: HOME_PUBLIC_FAILURE_COOLDOWN_MS };
/** Signed-out answers of /api/rankings/home: every home visitor reads two lists, which depend only on the address when no token is sent. */
export const sharedHomeRankingAnswers = createSharedPublicResponses(publicAnswerOptions);
/** Answers of /api/public/banner-slots: the member-event popup asks it every 15 s on every page. The answer depends only on the address. */
export const sharedBannerSlotAnswers = createSharedPublicResponses(publicAnswerOptions);
