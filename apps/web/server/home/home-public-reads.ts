import "server-only";
import { createShortSharedCache, PUBLIC_READ_STALE_MS, PUBLIC_READ_TIMEOUT_MS, type ShortSharedCacheOptions } from "../cache/short-shared-cache";
import { createSharedPublicResponses } from "../cache/shared-public-response";
import { logPublicRead } from "../analytics/performance-logger";
import { isAwsHosting } from "../config/hosting";

/**
 * The public reads of the home page (banners, slot banners, notices, shorts; the gallery pool caches itself in its repository) are the
 * same for every visitor of a locale. The home renders on every request, so without this each request read all of them from the database:
 * on 12/02 06:10~06:28 a steady 2 home requests a second held the production database at 99% CPU for 18 minutes (INCIDENT-HOME-OUTAGE-1202).
 * One task reads each at most once per `HOME_PUBLIC_TTL_MS`, shares a read in progress, serves the last good answer when the database
 * fails or takes longer than 5 s, and after a failure waits `HOME_PUBLIC_FAILURE_COOLDOWN_MS` before asking again.
 */
export const HOME_PUBLIC_TTL_MS = 30_000;
export const HOME_PUBLIC_FAILURE_COOLDOWN_MS = 5_000;

export type HomePublicRead = "homeBanners" | "homeSlots" | "homeNotices" | "homeShorts";

const staleLog = (name: string) => (key: string, reason: "error" | "timeout", ageMs: number) =>
  console.warn(JSON.stringify({ event: "home_public_stale", name, key, reason, ageMs }));
const options = (name: string): ShortSharedCacheOptions => ({
  ttlMs: HOME_PUBLIC_TTL_MS, staleOnErrorMs: PUBLIC_READ_STALE_MS, readTimeoutMs: PUBLIC_READ_TIMEOUT_MS,
  failureCooldownMs: HOME_PUBLIC_FAILURE_COOLDOWN_MS, onStale: staleLog(name),
  onLoad: (key, durationMs, outcome) => { if (isAwsHosting()) logPublicRead(name, key, durationMs, outcome); },
});

const cache = createShortSharedCache<unknown>({ ...options("home"), maxEntries: 32 });

/** `variant` carries anything besides the locale that changes the answer (a server flag), so two answers never share a key. */
export function readHomePublic<T>(name: HomePublicRead, locale: string, variant: string, load: () => Promise<T>): Promise<T> {
  return cache.read(`${name}:${locale}:${variant}`, load) as Promise<T>;
}

/** Signed-out answers of /api/rankings/home: every home visitor reads two lists, which depend only on the address when no token is sent. */
export const sharedHomeRankingAnswers = createSharedPublicResponses(options("rankings"));
/** Answers of /api/public/banner-slots: the member-event popup asks it on every page. The answer depends only on the address. */
export const sharedBannerSlotAnswers = createSharedPublicResponses(options("bannerSlots"));

export function clearHomePublicReads() {
  cache.clear();
  sharedHomeRankingAnswers.clear();
  sharedBannerSlotAnswers.clear();
}
