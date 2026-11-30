"use client";
import { BoardAdRail } from "@/features/groups/ui/board-ad-rail";
import { FanAction } from "@/components/fan-ui/fan-action";
import { ReactionCount, ReactionIcon } from "@/components/fan-ui/reaction-count";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanPostThumb } from "@/components/fan-ui/fan-post-thumb";
import { FanText } from "@/components/fan-ui/fan-text";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { z } from "zod";
import { BannerSlot } from "@/components/banner-slot/banner-slot";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { boardHref } from "@/features/fanpage/domain/board-navigation";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { postPageSchema, postSchema, type FanPost } from "../domain/content";
import { postSlotTexts } from "../domain/post-title-slots";
import { fanPostThumbnail } from "../domain/post-thumbnail";
import { usePostNeighbors } from "./use-post-neighbors";
import styles from "./post-detail-more.module.css";

type Item = FanPost;
type Tab = "popular" | "latest";

/** 한 번에 표시하는 추천 글 수와 로딩 행 수. */
export const MORE_ROWS = 5;

const labels: Record<AppLocale, readonly [string, string, string]> = {
  ko: ["이 페이지의 다른 글", "인기", "최신"],
  get mn() { return this.en; },
  en: ["More from this page", "Popular", "Latest"],
  ja: ["このページの他の投稿", "人気", "新着"],
  "zh-Hans": ["此页面的其他帖子", "热门", "最新"],
  "zh-Hant": ["此頁面的其他貼文", "熱門", "最新"],
  es: ["Más de esta página", "Populares", "Recientes"],
  id: ["Lainnya dari halaman ini", "Populer", "Terbaru"],
  vi: ["Bài khác của trang này", "Phổ biến", "Mới nhất"],
  th: ["โพสต์อื่นในหน้านี้", "ยอดนิยม", "ล่าสุด"],
  pt: ["Mais desta página", "Populares", "Recentes"],
  fr: ["Plus de cette page", "Populaires", "Récents"],
  ru: ["Ещё на этой странице", "Популярное", "Новое"],
};

export const parseMore = (value: unknown) => typeof value === "object" && value !== null && "nextCursor" in value
  ? postPageSchema.parse(value)
  : { ...z.object({ items: z.array(postSchema).max(10) }).parse(value), nextCursor: null };

/** 글의 제목 칸, 없으면 본문 첫 줄. 번역하지 않은 원문이다. */
export function moreTitle(item: Pick<Item, "body">) {
  const [title, article] = postSlotTexts(item.body);
  return (title || article || item.body).split("\n")[0].trim();
}
function MoreRow({ item, slug, locale, tab }: { item: Item; slug: string; locale: AppLocale; tab: Tab }) {
  const copy = contentCopy(locale);
  const returnTo = boardHref(slug, locale);
  const href = `/c/${slug}/community/${item.id}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}${tab === "latest" ? "&more=latest" : ""}`;
  return <li data-row=""><Link className={styles.row} href={href as Route} data-post-more-row="">
    <FanPostThumb src={fanPostThumbnail(item)} className={styles.thumb} />
    <span className={styles.text}>
      <FanText role="row-title" className={styles.title}>{moreTitle(item)}</FanText>
      {/* 0은 그리지 않는다. 둘 다 0이면 숫자 줄이 없다(게시판 목록의 댓글 수와 같은 규칙). */}
      {(item.likeCount > 0 || item.commentCount > 0) && <FanText role="meta" className={styles.meta}>
        {item.likeCount > 0 && <span><ReactionIcon kind="like" /><span className={styles.srOnly}>{copy.like} </span><ReactionCount value={item.likeCount} locale={locale} /></span>}
        {item.commentCount > 0 && <span><ReactionIcon kind="comment" /><span className={styles.srOnly}>{copy.comments} </span><ReactionCount value={item.commentCount} locale={locale} /></span>}
      </FanText>}
    </span>
  </Link></li>;
}

/**
 * 글 상세 옆(1024 미만에서는 본문 아래) '이 페이지의 다른 글'. 같은 페이지의 인기·최신 팬 글을 읽는 사람의 권한 그대로 받아
 * 지금 글과 본문 아래 이전글·다음글에 이미 있는 글을 빼고 다섯 개를 보인다. 그 아래 팬페이지 관리 배너 자리(브랜드 페이지는 없음)는 배너가 없으면 아무것도 그리지 않는다.
 */
type MoreProps = { slug: string; postId: string; locale: AppLocale; banner?: boolean; ads?: boolean };

export function PostDetailMore(props: MoreProps) {
  const requested = useSearchParams().get("more");
  const [fallback, setFallback] = useState<string | null>(null);
  const key = JSON.stringify([props.slug, props.postId, props.locale]);
  const tab = requested === "latest" || (requested !== "popular" && fallback === key) ? "latest" : "popular";
  return <MoreList key={`${props.slug}:${props.postId}:${props.locale}`} {...props} tab={tab} onEmptyPopular={() => setFallback(key)} />;
}

function MoreList({ slug, postId, locale, banner = true, ads, tab, onEmptyPopular }: MoreProps & { tab: Tab; onEmptyPopular: () => void }) {
  // Keep the controls in the same column after the reader switches tabs.
  const [tabPlacement, setTabPlacement] = useState<boolean | null>(null);
  const [pagination, setPagination] = useState<{ tab: Tab; offset: number; cursor: string | null }>({ tab, offset: 0, cursor: null });
  // Reset together with the URL tab, which Next.js can commit after the click handler.
  const page = pagination.tab === tab ? pagination : { tab, offset: 0, cursor: null };
  if (page !== pagination) setPagination(page);
  const { offset, cursor } = page;
  const [title, popularLabel, latestLabel] = labels[locale], copy = contentCopy(locale), contentLocale = toContentLocale(locale);
  // 이웃 글을 알아야 뺄 수 있다. 알기 전에는 목록을 그리지 않고, 읽지 못하면 이웃 글 줄에도 글이 없으므로 그대로 보인다.
  const neighbors = usePostNeighbors(postId, locale).state;
  const neighborIds = neighbors.status === "ready" ? [neighbors.data.newer, neighbors.data.older].flatMap(post => post ? [post.id] : []) : [];
  const hiddenIds = [postId, ...neighborIds];
  const waiting = neighbors.status === "loading";
  const query = new URLSearchParams({ locale: contentLocale, limit: String(MORE_ROWS) });
  for (const id of hiddenIds) query.append("exclude", id);
  if (cursor) query.set("cursor", cursor);
  const base = `/api/celebrities/${encodeURIComponent(slug)}`;
  // 인기 목록 주소는 이웃 글과 무관해 함께 읽는다. 최신 목록은 서버가 빼고 다섯 개를 채우므로 이웃 글을 안 뒤에 읽는다.
  const url = tab === "popular" ? `${base}/popular-posts?period=week&locale=${contentLocale}` : waiting ? null : `${base}/posts?${query}`;
  const resource = useCommunityResource(url, parseMore, true, false, false, true);
  const [shownPage, setShownPage] = useState({ tab, offset });
  // The resource retains the previous response while pending. Keep its page and link context too.
  if (!resource.pending && (shownPage.tab !== tab || shownPage.offset !== offset)) {
    setShownPage({ tab, offset });
  }
  const visiblePage = resource.pending ? shownPage : { tab, offset };
  const data = !waiting && resource.state.status === "ready" ? resource.state.data : null;
  const eligible = data?.items.filter(item => !hiddenIds.includes(item.id)) ?? [];
  const start = visiblePage.offset >= eligible.length ? 0 : visiblePage.offset;
  const items = eligible.slice(start, start + MORE_ROWS);
  const nextCursor = data?.nextCursor;
  const hasMore = !resource.pending && (tab === "popular" ? eligible.length > start + MORE_ROWS : Boolean(nextCursor));
  const empty = data !== null && items.length === 0 && !hasMore;
  useEffect(() => {
    if (empty && !resource.pending && tab === "popular") onEmptyPopular();
  }, [empty, resource.pending, tab, onEmptyPopular]);
  // 읽는 사람이 탭을 고른 뒤에는 비어도 탭을 남긴다. 구역을 없애면 다른 탭으로 돌아갈 수 없다.
  const hidden = empty && tabPlacement === null;
  const inline = tabPlacement ?? (data === null || empty);
  function selectTab(next: Tab) {
    if (next === tab) return;
    setTabPlacement(inline);
    const url = new URL(window.location.href);
    if (next === "latest") url.searchParams.set("more", "latest");
    else url.searchParams.set("more", "popular");
    window.history.replaceState(null, "", url);
  }
  return <aside className={styles.rail} data-post-detail-more="" data-inline={inline ? "" : undefined} data-empty={hidden ? "" : undefined}>
    {!hidden && <section aria-busy={resource.pending || undefined} className={styles.panel} aria-labelledby={`post-more-${postId}`}>
      <header><FanText role="item" as="strong" id={`post-more-${postId}`}>{title}</FanText><FanTabs variant="segment" label={title} current={tab} className={styles.tabs} items={[{ key: "popular", label: popularLabel, onSelect: () => selectTab("popular") }, { key: "latest", label: latestLabel, onSelect: () => selectTab("latest") }]} /></header>
      {data
        ? items.length > 0 ? <ul className={styles.list}>{items.map(item => <MoreRow key={item.id} item={item} slug={slug} locale={locale} tab={visiblePage.tab} />)}</ul> : <div role="status"><FanText as="p" role="meta" className={styles.empty}>{copy.moreEmpty}</FanText></div>
        : !waiting && resource.state.status === "error"
          ? <div role="status" className={styles.failed}><FanText role="meta">{copy.failed}</FanText><FanAction variant="neutral" onClick={resource.retry}>{copy.retry}</FanAction></div>
          : <ul className={styles.list} aria-busy="true">{Array.from({ length: MORE_ROWS }, (_, index) => <li key={index} data-row="" className={styles.blank}><FanSkeleton shape="block" className={styles.thumb} /><span className={styles.text}><FanSkeleton /><FanSkeleton /></span></li>)}</ul>}
      {hasMore && <div className={styles.pagination}><FanAction variant="neutral" onClick={() => {
        if (tab === "popular") setPagination({ ...page, offset: start + MORE_ROWS });
        else if (nextCursor) setPagination({ ...page, cursor: nextCursor });
      }}>{copy.more}</FanAction></div>}
    </section>}
    {ads && <BoardAdRail locale={locale} />}
    {banner && <BannerSlot slot="fanpage_second" locale={locale} />}
  </aside>;
}
