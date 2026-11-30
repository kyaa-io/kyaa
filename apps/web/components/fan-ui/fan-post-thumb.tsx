"use client";
import { useState } from "react";
import { isVideoCover } from "@/features/fan-posts/domain/post-thumbnail";
import { FanIcon } from "./fan-icon";
import { Play } from "./fan-icons";
import styles from "./fan-post-thumb.module.css";

/** YouTube는 없는 표지 자리에 120×90 회색 그림을 보낸다. 그 그림은 실패로 본다. */
const isMissingYoutubeCover = (image: HTMLImageElement) => image.src.startsWith("https://i.ytimg.com/") && image.naturalWidth === 120;

/**
 * 글 목록 행의 사진 칸(4:3, 64×48). 사진이 없거나 못 읽으면 아무것도 그리지 않아 행은 글자만 남는다.
 * 행의 CSS는 `:has(> [data-fan-post-thumb])`로 사진 열을 둔다. 영상 표지(`isVideoCover`)는 가운데에 ▶를 겹친다(모든 글 목록 같은 규칙).
 */
export function FanPostThumb({ src, className }: Readonly<{ src?: string | null; className?: string }>) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return null;
  return <span className={[styles.thumb, className ?? ""].filter(Boolean).join(" ")} data-fan-post-thumb="">
    <img src={src} alt="" width={64} height={48} loading="lazy" decoding="async"
      // 서버에서 그린 사진은 화면이 붙기 전에 이미 실패했을 수 있다.
      ref={image => { if (image?.complete && image.getAttribute("src") && image.currentSrc && image.naturalWidth === 0) setBroken(src); }}
      onLoad={event => { if (isMissingYoutubeCover(event.currentTarget)) setBroken(src); }}
      onError={() => setBroken(src)} />
    {isVideoCover(src) && <span className={styles.play} aria-hidden="true" data-fan-post-play=""><FanIcon icon={Play} size={16} filled /></span>}
  </span>;
}
