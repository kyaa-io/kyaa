"use client";
import type { ReactNode } from "react";
import type { Route } from "next";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { type AppLocale, toContentLocale } from "@/i18n/locales";
import { dailyPageSchema } from "../domain/daily";
import { DailyPicture, dailyPostHref } from "./daily-post";
import postStyles from "@/features/fan-posts/ui/post-detail.module.css";
import styles from "./daily-detail.module.css";

const parsePage = (value: unknown) => dailyPageSchema.parse(value);
const dateTime = (value: string, locale: AppLocale) => new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Seoul" }).format(new Date(value));

/** A post opened from 일상: who wrote it, what it says, its items and comments, and the same creator's other posts. */
export function DailyDetail({ slug, noticeSlug, locale, creator, publishedAt, back, media, title, source, translation, menu, returnTo, children }: {
  slug: string; noticeSlug: string; locale: AppLocale; creator?: { name: string; image: string }; publishedAt: string; back: ReactNode; media: ReactNode;
  title: (className: string) => ReactNode; source: ReactNode; translation: ReactNode; menu: ReactNode; returnTo: string; children: ReactNode;
}) {
  const t = dailyCopy(locale), name = creatorName(slug, locale, creator?.name ?? slug);
  const page = useCommunityResource(`/api/daily?locale=${toContentLocale(locale)}&creator=${slug}`, parsePage);
  const others = page.state.status === "ready" ? page.state.data.posts.filter(post => post.slug !== noticeSlug).slice(0, 4) : [];
  return <div className={styles.page} data-daily-detail="" data-alone={page.state.status === "ready" && others.length === 0 ? "" : undefined} data-figma-node="89:2646 89:2772">
    <div className={styles.back}>{back}</div>
    <div className={styles.media}>{media}</div>
    <article className={styles.article} data-original-scope="">
      <div className={styles.author}>
        <Link href={`${creatorHomeHref(slug)}?locale=${locale}` as Route}>
          <CreatorAvatar slug={slug} src={creator?.image} size={32} photos={undefined} /><FanText role="item">{name}</FanText>
        </Link>
        <FanText role="meta" as="time">{dateTime(publishedAt, locale)}</FanText>
        <span className={styles.menu}>{menu}</span>
      </div>
      {title(postStyles.title!)}
      <div className={styles.source}><FanText role="meta">{source}</FanText>{translation}</div>
      {children}
    </article>
    {others.length > 0 && <aside className={styles.others} aria-labelledby="daily-others">
      <FanHeading as="h2" id="daily-others">{t("others", name)}</FanHeading>
      <ul>{others.map(post => <li key={post.id} data-row=""><Link href={dailyPostHref(post, locale, returnTo)} aria-label={post.text}><DailyPicture picture={post.picture} locale={locale} /></Link></li>)}</ul>
    </aside>}
  </div>;
}
