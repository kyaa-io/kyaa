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
import { type LeadMedia, instagramEmbedSrc, tiktokVideoId } from "../domain/lead-media";
import { platformName, PostItemsPhotoOverlay, useCoverOriginal } from "./post-items";
import styles from "./post-items.module.css";

/** Portrait pictures are shown whole in a 3:4 frame (Figma photo 390×520 · 560×747); wider pictures keep their own shape. */
const PORTRAIT_LIMIT = 3 / 4;
const COVER_RATIO = 9 / 16;
const TIKTOK = "https://www.tiktok.com";
const INSTAGRAM = "https://www.instagram.com";
/** The home shorts player waits as long before it offers the original (features/home/ui/shorts-player.tsx). */
const PLAYER_WAIT_MS = 8000;
/** Instagram's page is in but has not said it holds the post: a deleted or closed post never says so. */
const EMBED_WAIT_MS = 3000;
/** TikTok's answer to a play with sound the browser refused. */
const AUTOPLAY_REFUSED = 3002;
/** A pause this soon after the sound was turned on is the browser refusing it. */
const UNMUTE_SETTLE_MS = 1000;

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

/** Instagram's embed page tells its parent "MOUNTED" (a JSON string) once the post is drawn, and "MEASURE" with the height of the whole
 * card (header, video and the rows under it); its "post not available" page never sends MOUNTED. */
function instagramMessage(data: unknown): { type?: unknown; details?: { height?: unknown } } | null {
  if (typeof data !== "string") return null;
  try { return JSON.parse(data) as ReturnType<typeof instagramMessage>; } catch { return null; }
}

/** Retry and the original post, over the cover that came back. While they show, the page's other link to the same post steps aside (`useCoverOriginal`). */
function LeadTrouble({ href, locale, focus, onRetry }: { href: string; locale: AppLocale; focus: boolean; onRetry: () => void }) {
  const box = useRef<HTMLSpanElement>(null), { setCoverOriginal } = useCoverOriginal();
  useEffect(() => { if (focus) box.current?.querySelector("button")?.focus({ preventScroll: true }); }, [focus]);
  useEffect(() => { setCoverOriginal(href); return () => setCoverOriginal(null); }, [href, setCoverOriginal]);
  return <span ref={box} className={styles.leadTrouble} data-lead-trouble="">
    <FanAction variant="neutral" onClick={onRetry}>{contentCopy(locale).retry}</FanAction>
    <FanAction variant="neutral" href={href} external trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{postItemCopy(locale)("original", platformName(href, locale) ?? "")}</FanAction>
  </span>;
}

/** The platform's own player in the media column: TikTok's player page, or Instagram's embed page. The cover comes back with retry and the
 * original post over it when the page does not arrive, when Instagram's page holds no post, when TikTok reports an error, and when TikTok is ready but never starts the video. */
function LeadPlayer({ measure, src, tiktok, href, image, title, locale, onRetry }: { /** 일상: the frame takes the card's own height. */ measure: boolean; src: string; tiktok: boolean; href: string; image: string; title: string; locale: AppLocale; onRetry: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const keyboardHere = useRef(false);
  /** TikTok: the one try at sound. When it was made; 0 once the video was asked to run muted instead. */
  const soundAt = useRef<number>(undefined);
  const startMuted = () => { soundAt.current = 0; sendTikTok(frame.current, "mute", "play"); };
  /** Instagram: loading → arrived (its page is in) → shown (it holds the post; the video is then Instagram's to play). TikTok: loading → ready → playing. */
  const [state, setState] = useState<"loading" | "arrived" | "shown" | "ready" | "playing" | "trouble">("loading");
  // The play button that opened this is gone; the keyboard goes on from the player, and from retry when the cover comes back.
  useEffect(() => { frame.current?.focus({ preventScroll: true }); }, []);
  /** Instagram's card is taller than the video's frame: the frame takes the height the page reports so nothing is cut off. */
  const [height, setHeight] = useState<number>();
  const fail = () => { keyboardHere.current = document.activeElement === frame.current; setState("trouble"); };
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (!tiktok) {
        if (event.origin !== INSTAGRAM) return;
        const message = instagramMessage(event.data);
        if (message?.type === "MOUNTED") setState("shown");
        else if (measure && message?.type === "MEASURE" && typeof message.details?.height === "number" && message.details.height > 0) setHeight(message.details.height);
        return;
      }
      if (event.origin !== TIKTOK || !event.data?.["x-tiktok-player"]) return;
      const { type, value } = event.data;
      if (type === "onPlayerReady") setState(current => current === "loading" ? "ready" : current);
      // Either says the video runs: its state, or a clock past zero.
      else if ((type === "onStateChange" && value === 1) || (type === "onCurrentTime" && value?.currentTime > 0)) {
        setState("playing");
        // TikTok's player starts muted. The visitor asked for this video with our play button, so its sound is turned on.
        if (soundAt.current === undefined) { soundAt.current = Date.now(); sendTikTok(frame.current, "unMute"); }
      }
      else if (type === "onStateChange" && value === 2 && soundAt.current && Date.now() - soundAt.current < UNMUTE_SETTLE_MS) startMuted();
      else if (type === "onPlayerError") {
        if (value?.errorCode === AUTOPLAY_REFUSED) startMuted(); else fail();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [tiktok]);
  useEffect(() => {
    if (state === "playing" || state === "shown" || state === "trouble") return;
    // Ready but silent: a browser may hold back a play with sound without saying so. Half way through the wait the video is asked to start muted.
    const muted = state === "ready" ? window.setTimeout(startMuted, PLAYER_WAIT_MS / 2) : undefined;
    const wait = window.setTimeout(fail, state === "arrived" ? EMBED_WAIT_MS : PLAYER_WAIT_MS);
    return () => { window.clearTimeout(muted); window.clearTimeout(wait); };
  }, [state]);
  if (state === "trouble") return <PublicPicture src={image} backdrop locale={locale} alt="" width={1080} height={1920}>
    <LeadTrouble href={href} locale={locale} focus={keyboardHere.current} onRetry={onRetry} />
  </PublicPicture>;
  return <span className={`${mediaFillClass} ${styles.leadFrame}`} data-media-fill="" data-lead-player={state} data-lead-platform={tiktok ? "tiktok" : "instagram"} data-measured={height ? "" : undefined} style={height ? { height } : undefined}>
    <iframe ref={frame} className={styles.leadPlayer} src={src} title={title} tabIndex={0} onLoad={tiktok ? undefined : () => setState(current => current === "loading" ? "arrived" : current)} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
  </span>;
}
const sendTikTok = (frame: HTMLIFrameElement | null, ...types: string[]) => types.forEach(type => frame?.contentWindow?.postMessage({ type, "x-tiktok-player": true }, TIKTOK));

/** The picture an official post opens with, in its own column, with the item pills over its bottom left (Figma 18:823 · 18:1215).
 * A video cover plays in place, in the platform's own player (TikTok's player page, Instagram's embed page); the way to the post itself is the "view original" link. */
export function PostLeadMedia({ lead, locale, original = false }: { lead: LeadMedia; locale: AppLocale; /** Keep the picture's own shape however tall it is (the post opened from 일상). */ original?: boolean }) {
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
    const player = videoId ? `${TIKTOK}/player/v1/${videoId}?autoplay=1` : instagramEmbedSrc(lead.href);
    body = play && player
      ? <LeadPlayer key={play} measure={original} src={player} tiktok={Boolean(videoId)} href={lead.href} image={lead.image} title={t("play", platform)} locale={locale} onRetry={() => setPlay(play + 1)} />
      : <PublicPicture key={lead.image} src={lead.image} backdrop locale={locale} alt="" width={1080} height={1920}>
        {player && <FanAction variant="text" type="button" className={styles.leadPlay} onClick={() => setPlay(1)} ariaLabel={t("play", platform)}><span className={styles.leadPlayMark} data-figma-node="118:285 118:1055"><FanIcon icon={Play} size={20} filled /></span></FanAction>}
      </PublicPicture>;
  }
  return <figure className={styles.lead} style={{ "--lead-ratio": original ? shape : Math.max(shape, PORTRAIT_LIMIT) } as CSSProperties} data-lead-media={lead.kind} data-figma-node="18:726 18:1188 118:283">
    {body}
    {play === 0 && <PostItemsPhotoOverlay lead />}
  </figure>;
}
