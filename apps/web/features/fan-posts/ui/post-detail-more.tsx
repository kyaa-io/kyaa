"use client";
import { BoardAdRail } from "@/features/groups/ui/board-ad-rail";
import { FanAction } from "@/components/fan-ui/fan-action";
import { ReactionCount, ReactionIcon } from "@/components/fan-ui/reaction-count";
import { FanPostThumb } from "@/components/fan-ui/fan-post-thumb";
import { FanText } from "@/components/fan-ui/fan-text";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useState } from "react";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { z } from "zod";
import { BannerSlot } from "@/components/banner-slot/banner-slot";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { boardHref } from "@/features/fanpage/domain/board-navigation";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { postSchema, type FanPost } from "../domain/content";
import { postSlotTexts } from "../domain/post-title-slots";
import { fanPostThumbnail } from "../domain/post-thumbnail";
import { popularWeekTitle } from "@/features/groups/ui/popular-posts";
import styles from "./post-detail-more.module.css";

type Item = FanPost;

/** 한 번에 표시하는 추천 글 수와 로딩 행 수. */
export const MORE_ROWS = 5;

export const parseMore = (value: unknown) => z.object({ items: z.array(postSchema).max(10) }).parse(value);

/** 글의 제목 칸, 없으면 본문 첫 줄. 번역하지 않은 원문이다. */
export function moreTitle(item: Pick<Item, "body">) {
  const [title, article] = postSlotTexts(item.body);
  return (title || article || item.body).split("\n")[0].trim();
}
function MoreRow({ item, slug, locale }: { item: Item; slug: string; locale: AppLocale }) {
  const copy = contentCopy(locale);
  const returnTo = boardHref(slug, locale);
  const href = `/c/${slug}/community/${item.id}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`;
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
 * 글 상세 옆(1024 미만에서는 게시판 목록 아래) '이번 주의 인기글'. 최신 글은 댓글 아래 게시판 목록(`PostBoardList`)이 맡는다.
 * 같은 글을 한 화면에 두 번 두지 않아, 지금 글과 게시판 목록에 지금 보이는 글을 빼고 다섯 개를 보인다.
 * 그 아래 팬페이지 관리 배너 자리(브랜드 페이지는 없음)는 배너가 없으면 아무것도 그리지 않는다.
 */
type MoreProps = { slug: string; postId: string; locale: AppLocale; banner?: boolean; ads?: boolean; listedIds: readonly string[] | null };

export function PostDetailMore(props: MoreProps) {
  return <MoreList key={`${props.slug}:${props.postId}:${props.locale}`} {...props} />;
}

/** `listedIds`가 null이면 게시판 목록이 아직 오지 않은 것이라, 겹치는 글을 그리지 않도록 로딩 자리를 둔다. */
function MoreList({ slug, postId, locale, banner = true, ads, listedIds }: MoreProps) {
  const [offset, setOffset] = useState(0);
  const copy = contentCopy(locale), contentLocale = toContentLocale(locale), title = popularWeekTitle(locale);
  const resource = useCommunityResource(`/api/celebrities/${encodeURIComponent(slug)}/popular-posts?period=week&locale=${contentLocale}`, parseMore, true, false, false, true);
  const data = listedIds && resource.state.status === "ready" ? resource.state.data : null;
  const eligible = data?.items.filter(item => item.id !== postId && !listedIds!.includes(item.id)) ?? [];
  const start = offset >= eligible.length ? 0 : offset;
  const items = eligible.slice(start, start + MORE_ROWS);
  const hasMore = eligible.length > start + MORE_ROWS;
  const empty = data !== null && items.length === 0;
  // 옆에 둘지 아래에 둘지는 처음 답으로 정한다. 목록 쪽을 넘겨 인기글이 모두 겹쳐도 화면이 1단·2단을 오가지 않는다.
  const [placement, setPlacement] = useState<boolean | null>(null);
  if (placement === null && data !== null) setPlacement(empty);
  const inline = placement ?? true;
  return <aside className={styles.rail} data-post-detail-more="" data-inline={inline ? "" : undefined} data-empty={empty ? "" : undefined}>
    {!empty && <section aria-busy={!data && resource.state.status !== "error" || undefined} className={styles.panel} aria-labelledby={`post-more-${postId}`}>
      <header><FanText role="item" as="strong" id={`post-more-${postId}`}>{title}</FanText></header>
      {data
        ? <ul className={styles.list}>{items.map(item => <MoreRow key={item.id} item={item} slug={slug} locale={locale} />)}</ul>
        : resource.state.status === "error"
          ? <div role="status" className={styles.failed}><FanText role="meta">{copy.failed}</FanText><FanAction variant="neutral" onClick={resource.retry}>{copy.retry}</FanAction></div>
          : <ul className={styles.list} aria-busy="true">{Array.from({ length: MORE_ROWS }, (_, index) => <li key={index} data-row="" className={styles.blank}><FanSkeleton shape="block" className={styles.thumb} /><span className={styles.text}><FanSkeleton /><FanSkeleton /></span></li>)}</ul>}
      {hasMore && <div className={styles.pagination}><FanAction variant="neutral" onClick={() => setOffset(start + MORE_ROWS)}>{copy.more}</FanAction></div>}
    </section>}
    {ads && <BoardAdRail locale={locale} />}
    {banner && <BannerSlot slot="fanpage_second" locale={locale} />}
  </aside>;
}
