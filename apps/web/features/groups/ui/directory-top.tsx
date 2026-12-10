"use client";
import { paginationCopy } from "@/i18n/catalogs/common__pagination";
/**
 * 모임 디렉터리 상단 세 블록(plan-ux-r8 G1·G2·얇은 배너, 사용자 2026-11-09 11:02 순서).
 * 내 아티스트: /api/groups?mine=joined&sort=visited&limit=10. Hot 게시글: /api/public/popular-posts?page=1(좋아요 → 댓글 → 최신).
 * 새 글 점은 응답에 마지막 방문 뒤 새 글 정보가 없어 그리지 않는다.
 */
import type { Route } from "next";
import { FanSelectMenu } from "@/components/fan-ui/fan-select-menu";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Plus } from "@/components/fan-ui/fan-icons";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanAvatarRail, type FanAvatarRailItem } from "@/components/fan-ui/fan-avatar-rail";
import { useHorizontalDrag } from "@/components/fan-ui/use-horizontal-drag";
import { FanPostRow } from "@/components/fan-ui/fan-post-row";
import { FanState } from "@/components/fan-ui/fan-state";
import { popularPostThumbnail } from "@/features/fan-posts/domain/post-thumbnail";
import { fanLoginHref } from "@/components/login-href";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { mayHaveSession } from "@/features/auth/client/session-hint";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { AdRewardBadge, useAdReward } from "@/features/home/ui/ad-reward";
import { localizedBannerHref, type HomeBanner } from "@/features/home/domain/home-banner";
import { popularPostsPageSchema, type PopularPost } from "@/features/popular-board/domain/popular-posts";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { groupApiQuery, groupHref, groupListSchema } from "../domain/contracts";
import { directoryTopCopy } from "./directory-top-copy";
import { useGroupRequest, useGroupResource } from "./use-group-resource";
import styles from "./directory-top.module.css";

const parseList = (value: unknown) => groupListSchema.parse(value);
const parsePosts = (value: unknown) => popularPostsPageSchema.parse(value);
const noSubscribe = () => () => {};
const ROWS = 5;
const SLOTS = 3;

function focusDirectorySearch() {
  const input = document.querySelector<HTMLInputElement>("[data-directory-explore] input");
  input?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  input?.focus({ preventScroll: true });
}

/** 오늘의 팬페이지 아래 카드(보석 2026-11-15 18:45 "카드로 묶고 제목 필요", 11-14 12:1x "글자 없이 세로 폭을 줄이기"를 대체): 제목 '내 아티스트' 아래 한 줄에 `+`(모임 찾기 → 검색 칸)와 가입한 페이지의 원형 사진.
 * 비로그인은 같은 줄 끝에 로그인 버튼. 사진 이름은 화면에 쓰지 않고 링크 이름(aria-label)·툴팁으로 둔다. */
export function MyArtists({ locale, loginPath }: { locale: AppLocale; loginPath: string }) {
  const c = directoryTopCopy(locale);
  const session = useGroupRequest();
  const joined = useGroupResource(session.ready && session.authenticated ? groupApiQuery({ mine: "joined", sort: "visited", limit: "10" }) : null, parseList);
  const guest = session.ready && !session.authenticated;
  const items = joined.data?.items ?? [];
  const waiting = !session.ready || (session.authenticated && joined.loading && !joined.data);
  const add: FanAvatarRailItem = { key: "add", row: "artist-add", name: c.findGroups, icon: <FanIcon icon={Plus} size={20} />, dashed: true, href: "#directory-explore", onSelect: (event) => { event.preventDefault(); focusDirectorySearch(); } };
  const artists: FanAvatarRailItem[] = waiting ? [] : items.map((page) => ({ key: page.id, row: "artist", name: page.name, href: groupHref(page, locale), image: { slug: page.slug, src: page.imageUrl } }));
  return <section className={styles.artists} data-compact={(!waiting && !items.length) || undefined} aria-labelledby="directory-my-artists" data-directory-block="my-artists">
    <FanHeading id="directory-my-artists">{c.myArtists}</FanHeading>
    <div className={styles.row}>
    <FanAvatarRail locale={locale} className={styles.rail} label={c.myArtists} names={false} items={[add, ...artists]} loading={waiting ? SLOTS : 0} loadingRow="artist-loading" />
    {guest ? <FanAction className={styles.login} variant="neutral" size="sm" href={fanLoginHref(locale, loginPath)}>{c.signIn}</FanAction> : null}
    </div>
  </section>;
}

const postHref = (post: PopularPost, locale: AppLocale) => post.source === "fan" ? `/c/${post.pageRef}/community/${post.id}?locale=${locale}` : `/pages/groups/${post.pageRef}?locale=${locale}&tab=board&post=${post.id}`;
const pageHref = (post: PopularPost, locale: AppLocale) => post.source === "fan" ? `/${post.pageRef}?locale=${locale}` : `/pages/groups/${post.pageRef}?locale=${locale}`;
const firstLine = (title: string) => title.split("\n").map((line) => line.trim()).find(Boolean) ?? title;

/** 로그인 여부에 맞는 읽기 한 벌(손님은 공개 목록, 로그인은 본인 목록). 주소가 없으면 읽지 않는다. */
function useHotList(url: string | null) {
  const auth = useByUsAuth(), signedIn = auth.ready && auth.authenticated;
  const hinted = useSyncExternalStore(noSubscribe, mayHaveSession, () => false);
  const publicAllowed = auth.ready ? !auth.authenticated : !hinted;
  const anonymous = useCommunityResource(url && publicAllowed ? url : null, parsePosts, false, true, true), viewer = useCommunityResource(url && signedIn ? url : null, parsePosts, false, true);
  return signedIn ? viewer : anonymous;
}

export function HotPosts({ locale }: { locale: AppLocale }) {
  const c = directoryTopCopy(locale);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<"likes" | "comments" | "views" | "latest">("likes");
  const [period, setPeriod] = useState<"today" | "week" | "month">("today");
  const [picked, setPicked] = useState(false);
  const listUrl = (value: "today" | "week" | "month") => `/api/public/popular-posts?locale=${toContentLocale(locale)}&page=1&sort=${sort}&period=${value}`;
  const isEmpty = (list: ReturnType<typeof useHotList>) => list.state.status === "ready" && list.state.data.items.length === 0;
  const primary = useHotList(listUrl(period));
  // 기간을 직접 고르지 않은 첫 화면에서 오늘 글이 없으면 구역을 비우지 않고 7일, 그것도 없으면 30일 목록을 보여 주며,
  // 기간 칸에는 실제로 보여 주는 기간을 적는다. 사용자가 고른 기간은 넓히지 않는다.
  const widen = !picked && period === "today";
  const week = useHotList(widen && isEmpty(primary) ? listUrl("week") : null);
  const month = useHotList(widen && isEmpty(primary) && isEmpty(week) ? listUrl("month") : null);
  const shownPeriod = widen && isEmpty(primary) ? (isEmpty(week) ? "month" : "week") : period;
  const { state, retry } = shownPeriod === "month" && widen ? month : shownPeriod === "week" && widen ? week : primary;
  const ready = state.status === "ready";
  const total = ready ? state.data.items.length : 0;
  const items = ready ? state.data.items.slice(page * ROWS, (page + 1) * ROWS) : [];
  if (ready && total === 0 && widen && sort === "likes") return null;
  return <section className={styles.hot} aria-labelledby="directory-hot-posts" data-directory-block="hot-posts">
    <div className={styles.hotHead}><FanHeading id="directory-hot-posts">{c.hotTitle}</FanHeading><div className={styles.hotFilters}>
      <FanSelectMenu label={c.periodLabel} value={shownPeriod} align="end" onValueChange={value => { if (value === "today" || value === "week" || value === "month") { setPeriod(value); setPicked(true); setPage(0); } }} options={(["today", "week", "month"] as const).map(value => ({ value, label: c.period[value] }))} />
      <FanSelectMenu label={c.hotTitle} accessibleName={c.hotSort[sort]} value={sort} align="end" onValueChange={value => { if (value === "likes" || value === "comments" || value === "views" || value === "latest") { setSort(value); setPage(0); } }} options={(["likes", "comments", "views", "latest"] as const).map(value => ({ value, label: c.hotSort[value] }))} /></div></div>
    {state.status === "error" ? <div className={styles.state}><FanState inline compact kind="error" title={c.hotError} actions={<FanAction variant="text" size="sm" onClick={retry}>{c.retry}</FanAction>} /></div>
      : <ul className={styles.posts}>{!ready ? Array.from({ length: ROWS }, (_, i) => <li key={i} className={styles.post} data-row="hot-loading" aria-hidden="true"><FanSkeleton shape="circle" width={32} height={32} /><FanSkeleton width="70%" height={16} /><FanSkeleton width="40%" height={12} /></li>)
        : <>{items.map((post) => <li key={`${post.source}:${post.id}`} className={styles.postItem} data-row="hot-post">
          <FanPostRow locale={locale} columns="compact" href={postHref(post, locale)} title={firstLine(post.title)} thumbnail={popularPostThumbnail(post)} commentCount={post.commentCount}
            source={{ label: post.pageName, href: pageHref(post, locale) }} author={post.nickname} time={post.createdAt} views={post.viewCount} likes={post.likeCount} />
        </li>)}{total === 0 ? <li data-row="hot-empty"><FanState kind="empty" title={c.hotEmpty} /></li> : null}</>}</ul>}
    {state.status === "error" || (ready && total === 0) ? null : <div className={styles.more}><nav aria-label={c.hotTitle}><FanIconButton aria-label={paginationCopy(locale).previous} disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft /></FanIconButton><span aria-current="page">{page + 1} / {Math.max(1, Math.ceil(total / ROWS))}</span><FanIconButton aria-label={paginationCopy(locale).next} disabled={(page + 1) * ROWS >= total} onClick={() => setPage(page + 1)}><ChevronRight /></FanIconButton></nav></div>}
  </section>;
}

/** 띠 그림(가로가 세로의 8배 넘는 원본, 716×180·2720×240)이 있으면 꽉 채우고, 아니면 흰 바탕에 썸네일과 제목. */
const isStrip = (banner: HomeBanner) => banner.desktopImage.width / banner.desktopImage.height >= 8;

export function ThinCarousel({ banners, locale }: { banners: readonly HomeBanner[]; locale: AppLocale }) {
  return banners.length ? <DirectoryBannerCarousel banners={banners} locale={locale} /> : null;
}

function DirectoryBannerCarousel({ banners, locale }: { banners: readonly HomeBanner[]; locale: AppLocale }) {
  const c = directoryTopCopy(locale);
  const [index, setIndex] = useState(0);
  const drag = useHorizontalDrag<HTMLAnchorElement>("banner", (step) => setIndex((value) => (value + step + banners.length) % banners.length));
  const banner = banners[index % banners.length]!;
  const reward = useAdReward(banner);
  const badge = <AdRewardBadge mark={reward.mark} locale={locale} />;
  const mobile = banner.mobileImage ?? banner.desktopImage;
  const href = localizedBannerHref(banner.href, locale);
  const fill = isStrip(banner);
  const ad = banner.category === "ad" ? { "data-ad-banner": banner.id, "data-ad-placement": "groups_banner" } : undefined;
  const move = (step: number) => setIndex((value) => (value + step + banners.length) % banners.length);
  return <section className={styles.thin} data-fill={fill || undefined} aria-roledescription="carousel" aria-label={c.bannerLabel} data-directory-block="thin-banner">
    {fill
      ? <a {...ad} className={styles.thinFull} href={href} aria-label={banner.title} {...drag} onClick={reward.claim}>
        <picture><source media="(min-width: 64rem)" srcSet={banner.desktopImage.url} width={banner.desktopImage.width} height={banner.desktopImage.height} /><img src={mobile.url} width={mobile.width} height={mobile.height} alt="" /></picture>
        {badge}
      </a>
      : <a {...ad} className={styles.thinSlide} href={href} {...drag} onClick={reward.claim}>
        <picture className={styles.thinImage}><source media="(min-width: 64rem)" srcSet={banner.desktopImage.url} width={banner.desktopImage.width} height={banner.desktopImage.height} /><img src={mobile.url} width={mobile.width} height={mobile.height} alt="" /></picture>
        <span className={styles.thinCopy}><span className={styles.thinTitle}>{banner.title}</span><span className={styles.thinAction}>{banner.ctaLabel}</span></span>
        {badge}
      </a>}
    {banners.length > 1 ? <div className={styles.thinControls}>
      <FanAction variant="text" size="sm" ariaLabel={c.previousBanner} onClick={() => move(-1)} leadingIcon={<ChevronLeft aria-hidden="true" />} />
      <span aria-live="polite">{index + 1}/{banners.length}</span>
      <FanAction variant="text" size="sm" ariaLabel={c.nextBanner} onClick={() => move(1)} leadingIcon={<ChevronRight aria-hidden="true" />} />
    </div> : null}
  </section>;
}
