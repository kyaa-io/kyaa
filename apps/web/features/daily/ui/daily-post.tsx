"use client";
import { useState } from "react";
import type { Route } from "next";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Play } from "@/components/fan-ui/fan-icons";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { ContentAssetImage, PhotoFailedFrame } from "@/features/content-safety/ui/content-asset";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { ItemCategory } from "@/features/post-items/domain/post-items";
import { PostItemsCounts, PostItemsProvider } from "@/features/post-items/ui/post-items";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import type { AppLocale } from "@/i18n/locales";
import { isPrivateNoticeImage } from "@/server/notice/notice-domain";
import { dailyLead, type DailyPost } from "../domain/daily";
import { DailyHeart } from "./daily-heart";
import styles from "./daily.module.css";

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

/** One post of the grid: a 3:4 picture with what is in it, the name of one item, then the author and the heart. The text and the picture's own ratio are on the post page. */
export function DailyPostItem({ post, locale, returnTo, category, figmaNode }: { post: DailyPost; locale: AppLocale; returnTo: string; category: ItemCategory | null; figmaNode?: string }) {
  const name = creatorName(post.celebritySlug, locale, post.celebrityName);
  const info = { items: post.items, editedAt: null, editedByKind: null, sourceUrl: null, sourcePlatform: null };
  const lead = dailyLead(post.items, category), t = postItemCopy(locale);
  const more = lead?.more ? t("more", lead.more) : "";
  const leadText = lead ? [lead.isAd ? t("ad") : "", lead.name, more].filter(Boolean).join(" ") : "";
  const href = dailyPostHref(post, locale, returnTo);
  /** 카드 부품 안의 정보 줄(132:159)은 카드마다 다른 인스턴스 id 를 갖는다. */
  const leadNode = figmaNode?.split(" ").map(node => `I${node};132:159`).join(" ");
  return <li className={styles.post} data-row="" data-daily-post={post.id} data-figma-node={figmaNode}>
    <div className={styles.top}>
      {/* One link holds the picture and the line under it: the line alone is 26 tall, and the count tag and the author already take the 44 around it. */}
      <Link className={styles.picture} href={href} aria-label={[name, post.text, leadText].filter(Boolean).join(" · ")}>
        <div className={styles.media}><DailyPicture picture={post.picture} locale={locale} /></div>
        {/* A card with no item keeps the line's height, so a row's authors stay level. */}
        <div className={styles.lead} data-daily-lead="" data-figma-node={leadNode}>{lead && <>
          {lead.isAd && <FanTag tone="notice" size="sm">{t("ad")}</FanTag>}
          <FanText role="label" className={styles.leadName}>{lead.name}</FanText>
          {more && <FanText role="meta" className={styles.leadMore}>{more}</FanText>}
        </>}</div>
      </Link>
      <PostItemsProvider info={info} locale={locale} hasPhoto sheetItems dailyBuy creator={{ slug: post.celebritySlug, name, image: post.celebrityImage }}>
        <div className={styles.over}>
          {post.picture.kind === "cover" && <span className={styles.play} aria-hidden="true"><FanIcon icon={Play} size={16} filled /></span>}
          <PostItemsCounts first={category} />
        </div>
      </PostItemsProvider>
    </div>
    <Link className={styles.author} href={`${creatorHomeHref(post.celebritySlug)}?locale=${locale}` as Route}>
      <span className={styles.face}><CreatorAvatar slug={post.celebritySlug} src={post.celebrityImage} size={32} photos={undefined} /></span>
      <FanText role="item">{name}</FanText>
    </Link>
    <DailyHeart post={post} locale={locale} returnTo={returnTo} />
  </li>;
}
