"use client";
import { useState } from "react";
import type { Route } from "next";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Play } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { OriginalAwareText } from "@/features/content-safety/ui/original-content";
import { ContentAssetImage, PhotoFailedFrame } from "@/features/content-safety/ui/content-asset";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { PostItemsPhotoOverlay, PostItemsProvider } from "@/features/post-items/ui/post-items";
import type { AppLocale } from "@/i18n/locales";
import { isPrivateNoticeImage } from "@/server/notice/notice-domain";
import type { DailyPost } from "../domain/daily";
import { DailyHeart } from "./daily-heart";
import styles from "./daily.module.css";

/** A video cover without a stored size is a phone video. */
export const pictureRatio = ({ picture }: Pick<DailyPost, "picture">) => picture.width && picture.height ? picture.width / picture.height : 9 / 16;
export const dailyDate = (value: string, locale: AppLocale) => new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(value));
export const dailyPostHref = (post: Pick<DailyPost, "celebritySlug" | "slug">, locale: AppLocale, returnTo: string) =>
  `/c/${post.celebritySlug}/notices/${post.slug}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}` as Route;

/** The post's picture. Private and mirrored photos go through the same readers as the post body. */
export function DailyPicture({ picture, locale }: { picture: DailyPost["picture"]; locale: AppLocale }) {
  const [failed, setFailed] = useState(false);
  const { src, width, height } = picture;
  const mirrored = picture.kind === "photo" && src.startsWith("/api/public/notice-media/");
  const prefix = mirrored ? "/api/public/notice-media/" : isPrivateNoticeImage(src) ? "/api/content-assets/" : null;
  if (prefix) return <ContentAssetImage noticeMedia={mirrored} asset={{ id: src.slice(prefix.length), width: width ?? 1080, height: height ?? 1920 }} locale={locale} alt="" failure="frame" />;
  if (failed) return <PhotoFailedFrame locale={locale} onRetry={() => setFailed(false)} />;
  return <img ref={node => { if (node?.complete && node.naturalWidth === 0) setFailed(true); }} src={src} alt="" width={width ?? 1080} height={height ?? 1920} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

/** One post. Below 768px: author, picture, text and heart. From there: picture, author and heart, text (DOM order stays; CSS places it). */
export function DailyPostItem({ post, locale, returnTo }: { post: DailyPost; locale: AppLocale; returnTo: string }) {
  const name = creatorName(post.celebritySlug, locale, post.celebrityName);
  const href = dailyPostHref(post, locale, returnTo);
  const info = { items: post.items, editedAt: null, editedByKind: null, sourceUrl: null, sourcePlatform: null };
  return <li className={styles.post} data-row="" data-daily-post={post.id} data-figma-node="85:221 85:250 85:1092 85:1093 85:1097 85:1098 85:1102 85:1103 85:1107 85:1108">
    <Link className={styles.author} href={`${creatorHomeHref(post.celebritySlug)}?locale=${locale}` as Route}>
      <span className={styles.face}><CreatorAvatar slug={post.celebritySlug} src={post.celebrityImage} size={32} photos={undefined} /></span>
      <FanText role="item">{name}</FanText>
      <FanText role="meta" as="time">{dailyDate(post.publishedAt, locale)}</FanText>
    </Link>
    <PostItemsProvider info={info} locale={locale} hasPhoto sheetItems creator={{ slug: post.celebritySlug, name, image: post.celebrityImage }}>
      <div className={styles.media} style={{ "--picture-ratio": pictureRatio(post) } as React.CSSProperties}>
        <Link className={styles.picture} href={href} aria-label={`${name} · ${post.text}`}><DailyPicture picture={post.picture} locale={locale} /></Link>
        {post.picture.kind === "cover" && <span className={styles.play} aria-hidden="true"><FanIcon icon={Play} size={16} filled /></span>}
        <PostItemsPhotoOverlay lead />
      </div>
    </PostItemsProvider>
    <FanText as="p" role="body" className={styles.text}><OriginalAwareText text={post.text} locale={locale} /></FanText>
    <DailyHeart post={post} locale={locale} returnTo={returnTo} />
  </li>;
}
