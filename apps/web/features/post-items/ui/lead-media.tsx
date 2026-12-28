"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { AppLocale } from "@/i18n/locales";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { ContentAssetImage, PhotoFailedFrame } from "@/features/content-safety/ui/content-asset";
import { isPrivateNoticeImage } from "@/server/notice/notice-domain";
import { MediaFill, mediaFillClass } from "@/components/fan-ui/media-fill";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowUpRight, Play } from "@/components/fan-ui/fan-icons";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { type LeadMedia, tiktokVideoId } from "../domain/lead-media";
import { platformName, PostItemsPhotoOverlay } from "./post-items";
import styles from "./post-items.module.css";

/** Portrait pictures are shown whole in a 3:4 frame (Figma photo 390×520 · 560×747); wider pictures keep their own shape. */
const PORTRAIT_LIMIT = 3 / 4;
const COVER_RATIO = 9 / 16;
const TIKTOK = "https://www.tiktok.com";
/** The home shorts player waits as long before it offers the original (features/home/ui/shorts-player.tsx). */
const PLAYER_WAIT_MS = 8000;
/** TikTok's answer to a play with sound the browser refused. */
const AUTOPLAY_REFUSED = 3002;

/** A public picture in the frame, with its blurred backdrop; `children` is what lies over it. One that does not load becomes the same failed frame as a stored notice photo. */
function PublicPicture({ src, backdrop, locale, alt, width, height, children }: { src: string; backdrop: boolean; locale: AppLocale; alt: string; width?: number; height?: number; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <MediaFill src={null} className={styles.leadFrame}><PhotoFailedFrame locale={locale} onRetry={() => setFailed(false)} /></MediaFill>;
  return <MediaFill src={backdrop ? src : null} className={styles.leadFrame}>
    {/* The server HTML starts this request, so it can fail before React listens for the error. */}
    <img ref={node => { if (node?.complete && node.naturalWidth === 0) setFailed(true); }} src={src} alt={alt} width={width} height={height} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    {children}
  </MediaFill>;
}

/** TikTok's player in the media column. When it does not answer, or answers with an error, the cover comes back with retry and the original post over it. */
function TikTokPlayer({ videoId, href, image, title, locale, onRetry }: { videoId: string; href: string; image: string; title: string; locale: AppLocale; onRetry: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "playing" | "trouble">("loading");
  useEffect(() => {
    const send = (type: string) => frame.current?.contentWindow?.postMessage({ type, "x-tiktok-player": true }, TIKTOK);
    const wait = window.setTimeout(() => setState(current => current === "loading" ? "trouble" : current), PLAYER_WAIT_MS);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== TIKTOK || event.source !== frame.current?.contentWindow || !event.data?.["x-tiktok-player"]) return;
      const { type, value } = event.data;
      if (type === "onPlayerReady") setState("ready");
      else if (type === "onStateChange" && value === 1) setState("playing");
      else if (type === "onPlayerError") {
        if (value?.errorCode === AUTOPLAY_REFUSED) { send("mute"); send("play"); } else setState("trouble");
      }
    };
    window.addEventListener("message", onMessage);
    return () => { window.clearTimeout(wait); window.removeEventListener("message", onMessage); };
  }, []);
  if (state === "trouble") return <PublicPicture src={image} backdrop locale={locale} alt="" width={1080} height={1920}>
    <span className={styles.leadTrouble} data-lead-trouble="">
      <FanAction variant="neutral" onClick={onRetry}>{contentCopy(locale).retry}</FanAction>
      <FanAction variant="neutral" href={href} external trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{postItemCopy(locale)("original", platformName(href, locale) ?? "")}</FanAction>
    </span>
  </PublicPicture>;
  return <span className={`${mediaFillClass} ${styles.leadFrame}`} data-media-fill="" data-lead-player={state}>
    <iframe ref={frame} className={styles.leadPlayer} src={`${TIKTOK}/player/v1/${videoId}?autoplay=1`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
  </span>;
}

/** The picture an official post opens with, in its own column, with the item pills over its bottom left (Figma 18:823 · 18:1215).
 * A video cover plays in place when the platform's player may be framed here (TikTok); an Instagram cover opens the post on Instagram. */
export function PostLeadMedia({ lead, locale, newWindowLabel }: { lead: LeadMedia; locale: AppLocale; newWindowLabel: string }) {
  /** 0: the cover. Each play or retry is a new player. */
  const [play, setPlay] = useState(0);
  const t = postItemCopy(locale);
  const shape = lead.kind === "photo" ? lead.width && lead.height ? lead.width / lead.height : PORTRAIT_LIMIT : COVER_RATIO;
  const portrait = shape < PORTRAIT_LIMIT;
  let body: ReactNode;
  if (lead.kind === "photo") {
    const src: string = lead.src, mirrored = src.startsWith("/api/public/notice-media/"), isPrivate = isPrivateNoticeImage(src);
    const asset = (prefix: string) => ({ id: src.slice(prefix.length), width: lead.width ?? 960, height: lead.height ?? 1280 });
    // The same three sources the post body draws (notice-body.tsx `image`): a members' asset, kyaa's mirrored copy, a public file.
    body = isPrivate ? <MediaFill src={null} className={styles.leadFrame}><ContentAssetImage asset={asset("/api/content-assets/")} locale={locale} alt={lead.alt} failure="frame" /></MediaFill>
      : mirrored ? <MediaFill src={portrait ? src : null} className={styles.leadFrame}><ContentAssetImage noticeMedia asset={asset("/api/public/notice-media/")} locale={locale} alt={lead.alt} failure="frame" /></MediaFill>
      : <PublicPicture key={src} src={src} backdrop={portrait} locale={locale} alt={lead.alt} width={lead.width ?? undefined} height={lead.height ?? undefined} />;
  } else {
    const videoId = tiktokVideoId(lead.href), platform = platformName(lead.href, locale) ?? "";
    const mark = <span className={styles.leadPlayMark}><FanIcon icon={Play} size={20} filled /></span>;
    body = play && videoId
      ? <TikTokPlayer key={play} videoId={videoId} href={lead.href} image={lead.image} title={t("play", platform)} locale={locale} onRetry={() => setPlay(play + 1)} />
      : <PublicPicture key={lead.image} src={lead.image} backdrop locale={locale} alt="" width={1080} height={1920}>
        {videoId
          ? <FanAction variant="text" type="button" className={styles.leadPlay} onClick={() => setPlay(1)} ariaLabel={t("play", platform)}>{mark}</FanAction>
          : <Link className={styles.leadPlay} href={lead.href} prefetch={false} target="_blank" rel="noopener noreferrer" aria-label={[t("original", platform), newWindowLabel].join(", ")} data-lead-play="" data-outbound-placement="content" data-outbound-kind="external">{mark}</Link>}
      </PublicPicture>;
  }
  return <figure className={styles.lead} style={{ "--lead-ratio": Math.max(shape, PORTRAIT_LIMIT) } as CSSProperties} data-lead-media={lead.kind} data-figma-node="18:726 18:1188">
    {body}
    {play === 0 && <PostItemsPhotoOverlay lead />}
  </figure>;
}
