import { FanPostCounts } from "@/components/fan-ui/fan-post-row";
import { FanPostThumb } from "@/components/fan-ui/fan-post-thumb";
import { fanUiText } from "@/components/fan-ui/fan-ui-copy";
import { visiblePostViews } from "@/components/fan-ui/post-view-count";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { OriginalMark } from "@/features/content-safety/ui/original-content";
import { originalContentProps } from "@/i18n/hangul";
import type { Route } from "next";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { ReactNode } from "react";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { homeNoticeCategoryLabels, type HomeNoticeSummary } from "@/features/home/domain/home-notice";
import type { AppLocale } from "@/i18n/locales";
import styles from "./notice-card.module.css";

export function formatHomeNoticeDate(value: string, locale: AppLocale) {
  const parts = new Intl.DateTimeFormat(locale, { calendar: "gregory", year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }).formatToParts(new Date(value));
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join(".");
}

type NoticeLink = { href: string; label: string };

/** A Korean title kept as the original on another-language screen: not machine-translated by the browser, and marked as the original beside it. */
const originalTitle = (title: string, locale: AppLocale) => "data-original-content" in originalContentProps(title, locale) ? { translate: "no" as const, lang: "ko", "data-original-content": "" as const } : {};

/** 홈·공지 목록·공지 상세가 함께 쓰는 공지 카드. 랭킹 카드와 같은 외곽(12 반경, 1px 선)에 제목 줄, 행, 아래 링크를 담는다.
 * 행은 글 목록 행(`FanPostRow`)과 같은 구성: 사진이 있으면 왼쪽 4:3 칸, 제목 한 줄과 댓글·좋아요 수, 분류·날짜·조회. */
export function NoticeCard({ locale, items, headingId, title, hiddenHeading, headAction, footer, soft = false, blockName = "notice-card", children }: {
  locale: AppLocale; items: readonly HomeNoticeSummary[]; headingId?: string; title?: string; hiddenHeading?: boolean; headAction?: NoticeLink; footer?: NoticeLink; soft?: boolean; blockName?: string; children?: ReactNode;
}) {
  return <section className={`${styles.card} ${soft ? styles.soft : ""}`} aria-labelledby={title ? headingId : undefined} data-home-block={blockName}>
    {title && <header className={hiddenHeading ? styles.srOnly : styles.head}><FanHeading id={headingId}>{title}</FanHeading>{headAction && <Link className={styles.headLink} href={headAction.href as Route}>{headAction.label} <span aria-hidden="true">›</span></Link>}</header>}
    {items.length > 0 && <ul className={styles.rows}>
      {items.map(item => <li key={item.id} className={styles.row} data-row="notice" data-original-scope="">
        <Link className={styles.link} href={`${item.linkHref ?? `/notices/${item.slug}`}?locale=${locale}` as Route}>
          <FanPostThumb src={item.thumbnail} className={styles.thumb} />
          {/* A notice without a translation keeps its Korean title and says so; titles are never machine-translated. */}
          <span className={styles.titleLine}><span className={styles.title} {...originalTitle(item.title, locale)}>{item.title}</span>{"data-original-content" in originalTitle(item.title, locale) && <FanTag tone="neutral" className={styles.originalTag}><OriginalMark kind="original" locale={locale} bare /></FanTag>}<FanPostCounts locale={locale} comments={item.commentCount} likes={item.likeCount} /></span>
          <span className={styles.meta}>
            <span className={styles.category}>{homeNoticeCategoryLabels[locale][item.category]}</span>
            <span className={styles.date}><time dateTime={item.publishedAt}>{formatHomeNoticeDate(item.publishedAt, locale)}</time>
              {visiblePostViews(item.viewCount, item.likeCount) !== undefined && <span>{fanUiText(locale, "viewsLabel", [item.viewCount!.toLocaleString(locale)])}</span>}
            </span>
          </span>
        </Link>
      </li>)}
    </ul>}
    {children}
    {footer && <Link className={styles.all} href={footer.href as Route}>{footer.label} <span aria-hidden="true">›</span></Link>}
  </section>;
}
