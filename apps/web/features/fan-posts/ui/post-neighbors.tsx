"use client";
import type { Route } from "next";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ChevronDown, ChevronUp } from "@/components/fan-ui/fan-icons";
import { FanPostCounts } from "@/components/fan-ui/fan-post-row";
import { FanPostThumb } from "@/components/fan-ui/fan-post-thumb";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanText } from "@/components/fan-ui/fan-text";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { postNeighborsSchema, type FanPost } from "../domain/content";
import { fanPostThumbnail } from "../domain/post-thumbnail";
import { moreTitle } from "./post-detail-more";
import styles from "./post-neighbors.module.css";

/** [목록 이름, 윗줄 ∧ 라벨(더 새 글), 아랫줄 ∨ 라벨(더 오래된 글)] */
export const neighborLabels: Record<AppLocale, readonly [string, string, string]> = {
  ko: ["이전글·다음글", "이전글", "다음글"],
  en: ["Previous and next posts", "Previous", "Next"],
  mn: ["Өмнөх ба дараагийн нийтлэл", "Өмнөх", "Дараах"],
  ja: ["前後の投稿", "前の投稿", "次の投稿"],
  "zh-Hans": ["上一篇和下一篇", "上一篇", "下一篇"],
  "zh-Hant": ["上一篇和下一篇", "上一篇", "下一篇"],
  es: ["Publicación anterior y siguiente", "Anterior", "Siguiente"],
  id: ["Postingan sebelum dan sesudahnya", "Sebelumnya", "Berikutnya"],
  vi: ["Bài trước và bài sau", "Bài trước", "Bài sau"],
  th: ["โพสต์ก่อนหน้าและถัดไป", "ก่อนหน้า", "ถัดไป"],
  pt: ["Publicação anterior e seguinte", "Anterior", "Seguinte"],
  fr: ["Publications précédente et suivante", "Précédente", "Suivante"],
  ru: ["Предыдущая и следующая записи", "Предыдущая", "Следующая"],
};

const parse = (value: unknown) => postNeighborsSchema.parse(value);

/**
 * 글 상세의 반응 버튼과 댓글 사이: 같은 팬페이지 게시판의 최신순에서 바로 위(∧ 이전글 = 더 새 글)·아래(∨ 다음글 = 더 오래된 글) 글.
 * 라벨은 네이버 카페와 같이 목록에서의 위치를 뜻한다(11/30 감독 R2).
 * 서버가 읽는 사람의 권한으로 고른 글만 온다. 없는 쪽은 줄을 만들지 않고, 둘 다 없으면 아무것도 그리지 않는다.
 */
export function PostNeighbors({ postId, slug, locale, boardHref }: { postId: string; slug: string; locale: AppLocale; boardHref: string }) {
  const resource = useCommunityResource(`/api/posts/${postId}/neighbors?locale=${toContentLocale(locale)}`, parse);
  const [listLabel, newerLabel, olderLabel] = neighborLabels[locale], copy = contentCopy(locale);
  if (resource.state.status === "loading") return <div className={styles.list} aria-busy="true" data-post-neighbors="">
    {[0, 1].map(index => <div key={index} className={styles.blank}><FanSkeleton width="100%" height={16} /></div>)}
  </div>;
  if (resource.state.status !== "ready") return <div role="status" className={styles.failed} data-post-neighbors=""><FanText role="meta">{copy.failed}</FanText><FanAction variant="text" onClick={resource.retry}>{copy.retry}</FanAction></div>;
  const rows = ([[resource.state.data.newer, newerLabel, ChevronUp, "newer"], [resource.state.data.older, olderLabel, ChevronDown, "older"]] as const)
    .filter((row): row is readonly [FanPost, string, typeof ChevronUp, "newer" | "older"] => Boolean(row[0]));
  if (!rows.length) return null;
  return <nav aria-label={listLabel} data-post-neighbors=""><ul className={styles.list}>
    {rows.map(([post, label, icon, side]) => <li key={side} data-row="" data-side={side}>
      <Link className={styles.row} href={`/c/${slug}/community/${post.id}?locale=${locale}&returnTo=${encodeURIComponent(boardHref)}` as Route}>
        <FanText role="label" className={styles.side}><FanIcon icon={icon} size={16} />{label}</FanText>
        <span className={styles.body}>
          <FanPostThumb src={fanPostThumbnail(post)} />
          <span className={styles.main}>
            <FanText role="row-title" className={styles.title}>{moreTitle(post)}</FanText>
            <span className={styles.counts}><FanPostCounts locale={locale} comments={post.commentCount} likes={post.likeCount} /></span>
          </span>
        </span>
      </Link>
    </li>)}
  </ul></nav>;
}
