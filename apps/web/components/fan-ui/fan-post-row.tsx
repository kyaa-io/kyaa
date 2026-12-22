"use client";
import type { FanStageKey } from "@/features/rewards/domain/fan-stage";
import type { PublicAuthorTier } from "@/features/rewards/domain/public-author-tier";
import { AuthorTierBadge } from "@/features/rewards/ui/author-tier-badge";
import { visiblePostViews } from "@/components/fan-ui/post-view-count";
import { Heart, MessageCircle, Star } from "lucide-react";
import type { Route } from "next";
import Link from "./hover-prefetch-link";
import type { ReactNode } from "react";

import { EditedMark } from "@/features/fan-posts/ui/edited-mark";
import type { AppLocale } from "@/i18n/locales";
import { FanPostThumb } from "./fan-post-thumb";
import { FanTag } from "./fan-tag";
import { fanUiText } from "./fan-ui-copy";
import styles from "./fan-post-row.module.css";

const pad = (value: number) => String(value).padStart(2, "0");
/** 오늘은 `HH:mm`, 그 밖은 `MM. DD.` */
export function fanPostTimeLabel(value: string | Date, now = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  return today ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : `${pad(date.getMonth() + 1)}. ${pad(date.getDate())}.`;
}

export type FanPostRowProps = Readonly<{
  href: string;
  locale: AppLocale;
  title: string;
  /** `title` 이 글 제목이 아니라 화면 문구(제목 없는 글의 대신 글)일 때. 그때는 원문 표식을 달지 않는다. */
  titleIsUiCopy?: boolean;
  /** 글의 첫 사진·영상 표지. 없으면 사진 칸 없이 글자만 보인다. */
  thumbnail?: string | null;
  notice?: boolean;
  commentCount?: number;
  /** 홈에서만 넘긴다. 누르면 그 페이지 게시판으로 간다. */
  source?: Readonly<{ label: string; href: string }>;
  author?: ReactNode;
  /** `author` 문자열에 화면 문구가 섞였을 때(`닉네임 · 아티스트`) 그중 사용자가 쓴 이름. 없으면 `author` 전체가 이름이다. */
  authorSource?: string;
  authorTier?: PublicAuthorTier;
  authorStage?: FanStageKey;
  /** 인증 아티스트가 쓴 글이면 작성자 이름 옆에 태그를 둔다. */
  authorArtist?: boolean;
  time?: string | Date;
  edited?: boolean;
  views?: number | null;
  likes?: number | null;
  /** 그 페이지의 아티스트가 이 글에 좋아요나 댓글을 남겼으면 아티스트 이름. 제목 옆에 금색 별을 둔다. */
  reactedBy?: string;
  /** 글 상세의 게시판 목록에서 지금 읽는 글. 행을 강조하고 제목 링크가 현재 페이지임을 알린다. */
  current?: boolean;
  density?: "home" | "board";
  /** `compact`: 768 이상 열 폭을 줄인다(모임 Hot 목록). */
  columns?: "default" | "compact";
  /** `stacked`: 모든 폭에서 제목 줄 아래에 작성자·날짜를 두고 댓글·좋아요 수를 제목 줄 끝에 붙인다(Wave 모임 홈 소식, Figma 58:665). */
  layout?: "row" | "stacked";
}>;

/** 글 행 제목 옆 댓글·좋아요 수(0이면 뺌). 공지 카드(`NoticeCard`)도 제목 옆에 같은 모양으로 쓴다. */
export function FanPostCounts({ locale, comments, likes }: { locale: AppLocale; comments?: number | null; likes?: number | null }) {
  const count = (value: number) => value.toLocaleString(locale);
  return <>
    {typeof comments === "number" && comments > 0 && <span className={styles.count} aria-label={fanUiText(locale, "commentsLabel", [count(comments)])}><MessageCircle size={13} fill="currentColor" aria-hidden="true" />{count(comments)}</span>}
    {typeof likes === "number" && likes > 0 && <span className={styles.count} data-count="likes" aria-label={fanUiText(locale, "likesLabel", [count(likes)])}><Heart size={13} fill="currentColor" aria-hidden="true" />{count(likes)}</span>}
  </>;
}

/** 게시판 목록 한 줄. 댓글·좋아요 수는 제목 옆(0이면 뺌, 공지 행도 같음). 값이 없는 열은 빼고 `—`를 쓰지 않는다. 사진 칸은 글에 사진·영상이 있을 때만 두고, 로고·프로필 사진·아이콘으로 채우지 않는다. */
export function FanPostRow({ href, locale, title, thumbnail, notice = false, commentCount, source, author, authorTier, authorStage, authorArtist = false, authorSource, titleIsUiCopy = false, time, edited = false, views, likes, reactedBy, current = false, density = "board", columns = "default", layout = "row" }: FanPostRowProps) {
  const count = (value: number) => value.toLocaleString(locale);
  const timeLabel = time === undefined ? "" : fanPostTimeLabel(time);
  const isoTime = time === undefined ? undefined : time instanceof Date ? time.toISOString() : time;
  return <div className={styles.row} data-density={density} data-columns={columns === "compact" ? "compact" : undefined} data-layout={layout === "stacked" ? "stacked" : undefined} data-notice={notice || undefined} data-current={current || undefined} data-fan-post-row>
    <FanPostThumb src={thumbnail} className={styles.thumb} />
    <div className={styles.head}>
      {notice && <FanTag tone="notice" size="sm">{fanUiText(locale, "noticeTag")}</FanTag>}
      <Link href={href as Route} className={styles.title} aria-current={current ? "page" : undefined} data-source-text={titleIsUiCopy ? undefined : ""}>{title}</Link>
      {reactedBy && <span className={styles.reacted} role="img" aria-label={fanUiText(locale, "artistReacted", [reactedBy])} data-artist-reacted><Star size={16} aria-hidden="true" /></span>}
      <FanPostCounts locale={locale} comments={commentCount} likes={likes} />
    </div>
    <div className={styles.meta}>
      {source && <Link href={source.href as Route} className={styles.source} title={source.label} data-source-text="">{source.label}</Link>}
      {author && <span className={styles.authorCell}><span className={styles.author} title={typeof author === "string" ? author : undefined} data-source-text={authorSource === undefined ? "" : undefined} data-source-part={authorSource}>{author}</span>{authorArtist ? <FanTag tone="artist" size="sm">{fanUiText(locale, "artistTag")}</FanTag> : <AuthorTierBadge tier={authorTier} stageKey={authorStage} locale={locale} />}</span>}
      {timeLabel && <time className={styles.time} dateTime={isoTime} suppressHydrationWarning>{timeLabel}</time>}
      {timeLabel && edited && <EditedMark locale={locale} />}
      {density === "board" && (typeof views === "number" && visiblePostViews(views, likes) !== undefined ? <span className={styles.number}>{fanUiText(locale, "viewsLabel", [count(views)])}</span> : <span className={styles.number} data-blank aria-hidden="true" />)}
    </div>
  </div>;
}
