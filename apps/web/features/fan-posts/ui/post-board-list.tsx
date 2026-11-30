"use client";
import { useEffect, useRef, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanPagination } from "@/components/fan-ui/fan-pagination";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanText } from "@/components/fan-ui/fan-text";
import { boardHref } from "@/features/fanpage/domain/board-navigation";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { boardCopy } from "@/features/groups/ui/board-copy";
import { viewAllText } from "@/features/media/ui/gallery-copy";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { postBoardPositionSchema } from "../domain/content";
import { feedPageSchema } from "../domain/feed";
import { CompactFeed } from "./compact-feed";
import styles from "./post-board-list.module.css";

/** 한 쪽의 글 수. 팬페이지 게시판과 같다. */
export const POST_BOARD_ROWS = 10;

const parsePosition = (value: unknown) => postBoardPositionSchema.parse(value);
const parsePage = (value: unknown) => feedPageSchema.parse(value);
const noop = () => undefined;

type Props = Readonly<{
  slug: string;
  postId: string;
  locale: AppLocale;
  creatorName?: string;
  /** 지금 목록에 보이는 글. 아직 모르면 null, 읽지 못했으면 빈 목록. 옆 인기글이 같은 글을 빼는 데 쓴다. */
  onListed: (ids: readonly string[] | null) => void;
}>;

/**
 * 글 상세의 댓글 아래: 이 글이 있는 팬페이지 자유게시판(팬 글·응원 글, 최신순)을 게시판과 같은 행(`CompactFeed` → `FanPostRow`)으로
 * 보인다. 처음에는 이 글이 있는 쪽을 열고 이 글의 행을 강조한다. 위아래 행이 이전글·다음글 역할을 한다.
 * 글의 자리를 읽지 못하면(응원 글만 있는 목록, DB 함수 적용 전) 첫 쪽을 강조 없이 연다.
 */
export function PostBoardList(props: Props) {
  return <BoardList key={`${props.slug}:${props.postId}:${props.locale}`} {...props} />;
}

function BoardList({ slug, postId, locale, creatorName, onListed }: Props) {
  const contentLocale = toContentLocale(locale), copy = contentCopy(locale), title = boardCopy(locale).free;
  const position = useCommunityResource(`/api/posts/${postId}/board-position?locale=${contentLocale}`, parsePosition);
  const [picked, setPicked] = useState<number | null>(null);
  const ownPage = position.state.status === "ready" ? Math.floor(position.state.data.before / POST_BOARD_ROWS) + 1 : position.state.status === "error" ? 1 : null;
  const page = picked ?? ownPage;
  const query = page === null ? null : new URLSearchParams({ locale: contentLocale, source: "fans", limit: String(POST_BOARD_ROWS), offset: String((page - 1) * POST_BOARD_ROWS) });
  // 다음 쪽을 읽는 동안 지금 쪽을 그대로 둔다.
  const list = useCommunityResource(query ? `/api/celebrities/${encodeURIComponent(slug)}/feed?${query}` : null, parsePage, true, false, false, true);
  const data = list.state.status === "ready" ? list.state.data : null;

  // 쪽을 읽는 동안에도 쪽 번호는 마지막으로 센 길이를 지킨다. 전체 수가 없는 응답은 다음 쪽이 있는지만 안다.
  const [counted, setCounted] = useState<number | null>(null);
  if (data && !list.pending && page !== null) {
    const pages = data.total === undefined ? page + (data.nextCursor ? 1 : 0) : Math.max(1, Math.ceil(data.total / POST_BOARD_ROWS));
    if (pages !== counted) setCounted(pages);
  }

  const failed = list.state.status === "error";
  const listedKey = data ? data.items.map(item => item.id).join() : failed ? "" : null;
  useEffect(() => { onListed(listedKey === null ? null : listedKey ? listedKey.split(",") : []); }, [listedKey, onListed]);

  const section = useRef<HTMLElement>(null);
  const openPage = (next: number) => {
    if (list.pending) return;
    setPicked(next);
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView?.({ block: "start" });
  };
  if (data && !data.items.length && (page ?? 1) === 1) return null;
  const board = boardHref(slug, locale, { source: "fans" });
  return <section ref={section} tabIndex={-1} className={styles.board} aria-labelledby={`post-board-${postId}`} data-post-board="">
    <FanSectionHeader id={`post-board-${postId}`} title={title} action={{ label: viewAllText(locale), href: board }} />
    {data
      ? <div aria-busy={list.pending || undefined}><CompactFeed items={data.items} currentId={postId} slug={slug} creatorName={creatorName} locale={locale} returnTo={board} onChanged={noop} /></div>
      : failed
        ? <div role="status" className={styles.failed}><FanText role="meta">{copy.failed}</FanText><FanAction variant="neutral" onClick={list.retry}>{copy.retry}</FanAction></div>
        : <FanSkeletonRows rows={POST_BOARD_ROWS} variant="post" ariaLabel={copy.loading} />}
    {counted !== null && counted > 1 && page !== null && <FanPagination page={page} pageCount={counted} onPage={openPage} locale={locale} label={title} />}
  </section>;
}
