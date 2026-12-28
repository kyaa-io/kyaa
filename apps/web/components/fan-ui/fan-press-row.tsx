"use client";

import type { ReactNode } from "react";
import { FanIcon } from "./fan-icon";
import { ChevronRight } from "./fan-icons";
import { FanText } from "./fan-text";
import styles from "./fan-press-row.module.css";

/** A list row that opens a sheet: a 20px icon, a small label over a one- or two-line title, and a chevron. The whole row is the press area (min 56). */
export function FanPressRow({ icon, label, title, onClick, controls }: Readonly<{ icon: ReactNode; label: string; title: string; onClick: () => void; controls?: string }>) {
  return <button type="button" className={styles.row} onClick={onClick} aria-haspopup="dialog" aria-controls={controls}>
    <span className={styles.icon} aria-hidden="true">{icon}</span>
    <span className={styles.text}>
      <FanText role="meta">{label}</FanText>
      <FanText role="row-title" className={styles.title}>{title}</FanText>
    </span>
    <FanIcon icon={ChevronRight} size={20} />
  </button>;
}
