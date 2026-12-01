import type { BannerSlotMap, HomeBanner } from "@/features/home/domain/home-banner";
import type { HomeGalleryPage, HomeShort } from "@/features/home/domain/home-gallery";
import type { HomeNoticePage } from "@/features/home/domain/home-notice";

export type HomeQueryResult<T> = { status: "fulfilled"; value: T } | { status: "rejected" };
/** A home section that has not answered by then is drawn as failed (that section only) instead of holding the page open. On 12/02 06:10 the
 * reads waited 10 s and more on a saturated database, and the open page ended in the page-wide error. The read itself keeps going and fills its cache. */
export const HOME_QUERY_LIMIT_MS = 5_000;
export function settleHomeQuery<T>(query: Promise<T>, limitMs = HOME_QUERY_LIMIT_MS): Promise<HomeQueryResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<HomeQueryResult<T>>(resolve => { timer = setTimeout(() => resolve({ status: "rejected" }), limitMs); });
  const settled = query.then<HomeQueryResult<T>, HomeQueryResult<T>>(value => ({ status: "fulfilled", value }), () => ({ status: "rejected" }));
  return Promise.race([settled, late]).finally(() => clearTimeout(timer));
}
export type HomeQueries = {
  homeBanners: Promise<HomeQueryResult<readonly HomeBanner[]>>;
  /** The managed slot banners of the home; the thin banner under the ranking is `home_below_board`. */
  homeSlots: Promise<HomeQueryResult<BannerSlotMap>>;
  /** kyaa home notices, pinned first then newest, at most 5 (R8-DATA N1). */
  homeNotices: Promise<HomeQueryResult<HomeNoticePage>>;
  /** Published home gallery photos still backed by their source, at most 12 (R8-DATA N2). */
  homeGallery: Promise<HomeQueryResult<HomeGalleryPage>>;
  /** YouTube videos of published LIVE records, at most 6 (R8-DATA N2). */
  homeShorts: Promise<HomeQueryResult<readonly HomeShort[]>>;
};
