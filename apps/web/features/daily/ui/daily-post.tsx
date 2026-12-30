"use client";
import { useState } from "react";
import type { Route } from "next";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Heart, MessageCircle } from "@/components/fan-ui/fan-icons";
import { FanItemThumb } from "@/components/fan-ui/fan-item-row";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanText } from "@/components/fan-ui/fan-text";
import { formatLocalizedFanCount } from "@/components/fan-ui/fan-count";
import { ContentAssetImage, PhotoFailedFrame } from "@/features/content-safety/ui/content-asset";
import { TranslatedText } from "@/features/content-safety/ui/use-automatic-translation";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { fanListTime } from "@/features/groups/ui/fan-list-time";
import { categoryIcon } from "@/features/post-items/ui/item-detail";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import type { AppLocale } from "@/i18n/locales";
import { isPrivateNoticeImage } from "@/server/notice/notice-domain";
import type { DailyPost } from "../domain/daily";
import styles from "./daily.module.css";

/** The post's picture. Private and mirrored photos go through the same readers as the post body. */
function Picture({ picture, locale }: { picture: DailyPost["picture"]; locale: AppLocale }) {
  const { src, width, height } = picture;
  const mirrored = picture.kind === "photo" && src.startsWith("/api/public/notice-media/");
  const prefix = mirrored ? "/api/public/notice-media/" : isPrivateNoticeImage(src) ? "/api/content-assets/" : null;
  if (prefix) return <ContentAssetImage noticeMedia={mirrored} asset={{ id: src.slice(prefix.length), width: width ?? 960, height: height ?? 1280 }} locale={locale} alt="" failure="frame" />;
  return <img src={src} alt="" width={width ?? undefined} height={height ?? undefined} loading="lazy" decoding="async" referrerPolicy="no-referrer" />;
}

/** One post. `grid` (1024px and wider) sums its items up in a line; below that each item is a chip under the picture and reactions follow. */
export function DailyPostItem({ post, locale, grid, returnTo }: { post: DailyPost; locale: AppLocale; grid: boolean; returnTo: string }) {
  const [failed, setFailed] = useState(false);
  const t = dailyCopy(locale), items = postItemCopy(locale);
  const href = `/c/${post.celebritySlug}/notices/${post.slug}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}` as Route;
  const name = creatorName(post.celebritySlug, locale, post.celebrityName);
  const places = post.items.filter(item => item.category === "place").length;
  const summary = [post.items.length > places && items("items", post.items.length - places), places > 0 && t("places", places)].filter(Boolean).join(" · ");
  const several = post.items.length > 1;
  const chips = post.items.map(item => <li key={item.id} data-row="" className={several ? styles.chipSeveral : styles.chipOne}>
    <Link className={styles.chip} href={href}>
      <FanItemThumb src={item.imageUrl} size={40} fallback={<FanIcon icon={categoryIcon[item.category]} size={20} />} />
      <span className={styles.chipText}><FanText role="meta">{items(item.category)}</FanText><FanText role="label" className={styles.chipName}>{[item.brand, item.name].filter(Boolean).join(" ")}</FanText></span>
    </Link>
  </li>);
  return <li className={styles.post} data-row="" data-daily-post={post.id}>
    <div className={styles.author}>
      <CreatorAvatar slug={post.celebritySlug} src={post.celebrityImage} size={32} photos={undefined} />
      <FanText role="item">{name}</FanText>
      <FanText role="meta" as="time">{fanListTime(post.publishedAt, locale)}</FanText>
    </div>
    <div className={styles.photo}>
      {failed ? <PhotoFailedFrame locale={locale} onRetry={() => setFailed(false)} />
        : <Link href={href} aria-label={`${name} · ${post.text}`} onErrorCapture={() => setFailed(true)}><Picture picture={post.picture} locale={locale} /></Link>}
    </div>
    {grid ? summary && <FanText role="meta" as="p" className={styles.summary}>{summary}</FanText>
      : several ? <FanScrollRow locale={locale} label={items("details")} className={styles.chips}>{chips}</FanScrollRow>
        : <ul className={styles.chips}>{chips}</ul>}
    <Link href={href} className={styles.text}><FanText role="body" as="span"><TranslatedText text={post.text} locale={locale} controls={false} className={styles.line} /></FanText></Link>
    {!grid && <p className={styles.reactions}>
      <span className={styles.reaction} aria-label={t("likes", post.likeCount)} role="img"><FanIcon icon={Heart} size={20} />{post.likeCount > 0 && <FanText role="meta">{formatLocalizedFanCount(locale, post.likeCount)}</FanText>}</span>
      <Link className={styles.reaction} href={href} aria-label={t("comments", post.commentCount)}><FanIcon icon={MessageCircle} size={20} />{post.commentCount > 0 && <FanText role="meta">{formatLocalizedFanCount(locale, post.commentCount)}</FanText>}</Link>
    </p>}
  </li>;
}
