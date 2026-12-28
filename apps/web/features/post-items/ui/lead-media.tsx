"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { ContentAssetImage } from "@/features/content-safety/ui/content-asset";
import { isPrivateNoticeImage } from "@/server/notice/notice-domain";
import { MediaFill } from "@/components/fan-ui/media-fill";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Play } from "@/components/fan-ui/fan-icons";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { type LeadMedia, tiktokVideoId } from "../domain/lead-media";
import { platformName, PostItemsPhotoOverlay } from "./post-items";
import styles from "./lead-media.module.css";

/** Portrait pictures are shown whole in a 3:4 frame (Figma photo 390×520 · 560×747); wider pictures keep their own shape. */
const PORTRAIT_LIMIT = 3 / 4;
const COVER_RATIO = 9 / 16;

/** The picture an official post opens with, in its own column, with the item pills over its bottom left (Figma 18:823 · 18:1215).
 * A video cover plays in place when the platform's player may be framed here (TikTok); an Instagram cover opens the post on Instagram. */
export function PostLeadMedia({ lead, locale, newWindowLabel }: { lead: LeadMedia; locale: AppLocale; newWindowLabel: string }) {
  const [playing, setPlaying] = useState(false);
  const t = postItemCopy(locale);
  const shape = lead.kind === "photo" && lead.width && lead.height ? lead.width / lead.height : lead.kind === "photo" ? PORTRAIT_LIMIT : COVER_RATIO;
  const ratio = Math.max(shape, PORTRAIT_LIMIT);
  const frame = (backdrop: string | null, picture: ReactNode, extra?: ReactNode) => <MediaFill src={shape < PORTRAIT_LIMIT ? backdrop : null} className={styles.frame}>{picture}{extra}</MediaFill>;
  let body: ReactNode;
  if (lead.kind === "photo") {
    const src: string = lead.src, isPrivate = isPrivateNoticeImage(src);
    const asset = (prefix: string) => ({ id: src.slice(prefix.length), width: lead.width ?? 960, height: lead.height ?? 1280 });
    // The same three sources the post body draws (notice-body.tsx `image`): a members' asset, kyaa's mirrored copy, a public file.
    const mirrored = src.startsWith("/api/public/notice-media/");
    const picture = isPrivate ? <ContentAssetImage asset={asset("/api/content-assets/")} locale={locale} alt={lead.alt} failure="frame" />
      : mirrored ? <ContentAssetImage noticeMedia asset={asset("/api/public/notice-media/")} locale={locale} alt={lead.alt} failure="frame" />
      : <img src={src} alt={lead.alt} width={lead.width ?? undefined} height={lead.height ?? undefined} />;
    body = frame(isPrivate ? null : src, picture);
  } else {
    const videoId = tiktokVideoId(lead.href), platform = platformName(lead.href, locale) ?? "";
    body = playing && videoId
      ? <span className={styles.frame} data-media-fill=""><iframe className={styles.player} src={`https://www.tiktok.com/player/v1/${videoId}?autoplay=1`} title={t("play", platform)} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></span>
      : frame(lead.image, <img src={lead.image} alt="" width={1080} height={1920} decoding="async" referrerPolicy="no-referrer" />,
        videoId
          ? <FanAction variant="text" type="button" className={styles.play} onClick={() => setPlaying(true)} ariaLabel={t("play", platform)}><span className={styles.playMark} data-lead-play=""><FanIcon icon={Play} size={20} filled /></span></FanAction>
          : <Link className={styles.play} href={lead.href} prefetch={false} target="_blank" rel="noopener noreferrer" aria-label={[t("original", platform), newWindowLabel].join(", ")} data-lead-play="" data-outbound-placement="content" data-outbound-kind="external"><span className={styles.playMark}><FanIcon icon={Play} size={20} filled /></span></Link>);
  }
  return <figure className={styles.lead} style={{ "--lead-ratio": ratio } as CSSProperties} data-lead-media={lead.kind} data-figma-node="18:726 18:1188">
    {body}
    {!playing && <PostItemsPhotoOverlay lead />}
  </figure>;
}
