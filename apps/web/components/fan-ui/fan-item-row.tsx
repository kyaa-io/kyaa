"use client";

import { useState, type ReactNode } from "react";
import { FanIcon } from "./fan-icon";
import { ChevronRight } from "./fan-icons";
import styles from "./fan-item-row.module.css";

/** A square product photo, or the given icon when there is none or it does not load; the icon also holds the box until the photo has arrived. `original` is asked for once if `src` (a resized copy) fails. The name beside it says what it is. */
export function FanItemThumb({ src, original, fallback, size }: Readonly<{ src?: string; original?: string; fallback: ReactNode; size: 40 | 64 | 96 }>) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
  const [useOriginal, setUseOriginal] = useState(false);
  const url = useOriginal ? original : src;
  const photo = url && status !== "failed", shown = photo && status === "loaded";
  const onError = () => !useOriginal && original && original !== src ? setUseOriginal(true) : setStatus("failed");
  return <span className={styles.thumb} data-size={size} data-item-thumb={photo ? "photo" : "icon"} data-loading={photo && !shown ? "" : undefined}>
    {!shown && <span aria-hidden="true">{fallback}</span>}
    {photo && <img key={url} src={url} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" onLoad={() => setStatus("loaded")} onError={onError} />}
  </span>;
}

/** A list row for one item (Figma ItemCard compact 17:1002): thumbnail 64, facts, chevron. The whole row is the press area.
 * `chevron={false}`: the facts name their own way in ("제품 정보 보기") and take the chevron's column. */
export function FanItemRow({ thumb, onClick, itemId, chevron = true, children }: Readonly<{ thumb: ReactNode; onClick: () => void; itemId: string; chevron?: boolean; children: ReactNode }>) {
  return <button type="button" className={styles.row} onClick={onClick} data-item-id={itemId} data-chevron={chevron ? undefined : "none"}>
    {thumb}
    {children}
    {chevron && <span className={styles.chevron} aria-hidden="true"><FanIcon icon={ChevronRight} size={20} /></span>}
  </button>;
}

/** A press row with its own content: a search result, a post in a list, a one-line card. The whole row is the press area (min 44).
 * `chevron` closes the row with a 20px arrow at its end. */
export function FanListRow({ onClick, chevron = false, className, children, figmaNode }: Readonly<{ onClick: () => void; chevron?: boolean; className?: string; children: ReactNode; figmaNode?: string }>) {
  return <button type="button" className={[styles.listRow, className ?? ""].join(" ")} onClick={onClick} data-figma-node={figmaNode}>
    {children}
    {chevron && <span className={styles.listChevron} aria-hidden="true"><FanIcon icon={ChevronRight} size={20} /></span>}
  </button>;
}
