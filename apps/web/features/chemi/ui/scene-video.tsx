"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import styles from "./scene-video.module.css";

type SceneVideoProps = {
  /** Extensionless URL of the MP4 and WebM pair. Render above a static poster. */
  src: string;
  mobileOnly?: boolean;
  once?: boolean;
  paused?: boolean;
  /** Keep a decoded frame on screen when explicitly paused or motion is reduced. */
  freezeFrame?: boolean;
  objectPosition?: string;
  /** Called once the video will not (or no longer) cover the art: it ended, failed, was skipped, or never started. */
  onSettle?: () => void;
};
/** How long a video may take to start playing before the caller stops waiting for it. */
const startWaitMs = 2500;
const seen = new Set<string>();

export function SceneVideo(props: SceneVideoProps) {
  return <Playback key={props.src} {...props} />;
}

function Playback({ src, mobileOnly, once, paused, freezeFrame, objectPosition, onSettle }: SceneVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const settleRef = useRef(onSettle);
  settleRef.current = onSettle;
  useEffect(() => {
    const settle = () => settleRef.current?.();
    const video = ref.current;
    if (!video || !window.IntersectionObserver || !window.matchMedia) { settle(); return; }
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: EventTarget & { saveData?: boolean } };
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const wide = matchMedia("(min-width: 48rem)");
    const key = "chemi-intro:" + src;
    let previous = seen.has(key);
    try { previous ||= sessionStorage.getItem(key) === "1"; } catch {}
    if (once && previous) { settle(); return; }
    let visible = false;
    let failed = false;
    let revision = 0;
    let startTimer: number | undefined;
    // 이 영상이 더는 그림을 덮지 않기로 한 상태. 멈추고, 뒤늦게 오는 `playing` 도 받지 않는다.
    const giveUp = () => {
      failed = true;
      window.clearTimeout(startTimer);
      video.pause();
      setPlaying(false);
      settle();
    };
    const update = () => {
      const attempt = ++revision;
      const skipped = failed || (motion.matches && freezeFrame === undefined) || (mobileOnly && wide.matches) ||
        nav.connection?.saveData || (nav.deviceMemory ?? 8) <= 2 || (nav.hardwareConcurrency || 8) <= 2;
      if (!visible || document.hidden || (paused && !freezeFrame && !motion.matches) || skipped) {
        video.pause();
        setPlaying(false);
        if (skipped) settle();
        return;
      }
      const frozen = freezeFrame === true || motion.matches;
      video.preload = frozen ? "auto" : "none";
      if (!video.hasAttribute("src")) video.src = src + (video.canPlayType("video/mp4") ? ".mp4" : ".webm");
      if (frozen) {
        video.pause();
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) setPlaying(true);
        return;
      }
      video.play()?.catch(() => {
        if (revision !== attempt) return;
        setPlaying(false);
        // 재생을 거절당했으면 타이머까지 기다리지 않고 바로 알린다.
        if (settleRef.current) giveUp();
      });
    };
    const sizeLoop = () => {
      if (!video.videoWidth || !src.startsWith("/chemi/video/")) return;
      const scale = 1.5 / window.devicePixelRatio;
      video.style.setProperty("--loop-width", `${video.videoWidth * scale}px`);
      video.style.setProperty("--loop-height", `${video.videoHeight * scale}px`);
    };
    window.addEventListener("resize", sizeLoop);
    if (once && onSettle) startTimer = window.setTimeout(giveUp, startWaitMs);
    const start = () => {
      if (failed) return;
      window.clearTimeout(startTimer);
      sizeLoop();
      setPlaying(true);
      if (once) {
        seen.add(key);
        try { sessionStorage.setItem(key, "1"); } catch {}
      }
    };
    const showStillFrame = () => {
      if (freezeFrame === true || (freezeFrame !== undefined && motion.matches)) update();
    };
    video.addEventListener("loadeddata", showStillFrame);
    const finish = () => { failed = true; setPlaying(false); window.clearTimeout(startTimer); settle(); };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    observer.observe(video);
    video.addEventListener("playing", start);
    video.addEventListener("ended", finish);
    video.addEventListener("error", finish);
    const events = [[document, "visibilitychange"], [motion, "change"], [wide, "change"], [nav.connection, "change"]] as const;
    for (const [target, event] of events) target?.addEventListener(event, update);
    return () => {
      ++revision;
      window.clearTimeout(startTimer);
      window.removeEventListener("resize", sizeLoop);
      observer.disconnect();
      video.pause();
      video.removeEventListener("loadeddata", showStillFrame);
      video.removeEventListener("playing", start);
      video.removeEventListener("ended", finish);
      video.removeEventListener("error", finish);
      for (const [target, event] of events) target?.removeEventListener(event, update);
    };
  }, [src, once, mobileOnly, paused, freezeFrame]);
  return <video ref={ref} muted playsInline loop={!once} preload="none" aria-hidden="true"
    className={styles.video} data-scene-loop={src.startsWith("/chemi/video/") || undefined} data-once={once || undefined} data-playing={playing || undefined}
    style={{ "--scene-focus": objectPosition } as CSSProperties} />;
}
