import type { AppLocale } from "@/i18n/locales";
import type { HomeCreatorMetric, HomeFanMetric, HomeRankingPeriod } from "./types";

export type RankingsTab = "fans" | "creators";
export type RankingMetric = HomeFanMetric | HomeCreatorMetric;

export const rankingUrl = (tab: RankingsTab, metric: RankingMetric, locale: AppLocale, limit?: number, period: HomeRankingPeriod = "all") =>
  `/api/rankings/home?kind=${tab}&metric=${metric}&locale=${locale}${limit ? `&limit=${limit}` : ""}${period === "all" ? "" : `&period=${period}`}`;

/** Rows a home list shows when opened, and rows it asks for. */
export const HOME_LIST_ROWS = 10;
/** The home card's first fan list. The server reads and the browser asks for this same address. */
export const homeFanListUrl = (locale: AppLocale, period: HomeRankingPeriod = "all") => rankingUrl("fans", "stamps", locale, HOME_LIST_ROWS, period);

/** A member's answer to `url`, read on the server for the member in the page request's cookie (that member's block rules and own row).
 * `owner` is the sign-in id the browser knows the member by; the browser uses the answer only for that member. */
export type RankingSeed = { owner: string; url: string; body: unknown };
