"use client";

import type { ReactNode } from "react";
import { FanIcon } from "./fan-icon";
import { ChevronRight } from "./fan-icons";
import { FanText } from "./fan-text";
import styles from "./fan-press-row.module.css";

/** A list row that opens a sheet: a 20px icon, a small label over a one- or two-line title, and a chevron. The whole row is the press area (min 56).
 * `title` as a list puts each entry on a line of its own, cut with "…" when it is too long; `more` ("외 2") closes the last line and is never cut.
 * `inPlace`: the row changes the card it is in instead of opening a sheet. */
export function FanPressRow({ icon, label, title, more, onClick, controls, inPlace = false }: Readonly<{ icon: ReactNode; label: string; title: string | readonly string[]; more?: string; onClick: () => void; controls?: string; inPlace?: boolean }>) {
  return <button type="button" className={styles.row} onClick={onClick} aria-haspopup={inPlace ? undefined : "dialog"} aria-controls={controls}>
    <span className={styles.icon} aria-hidden="true">{icon}</span>
    <span className={styles.text}>
      <FanText role="meta">{label}</FanText>
      {typeof title === "string" ? <FanText role="row-title" className={styles.title}>{title}</FanText>
        : title.map((line, index) => <FanText key={index} role="row-title" className={styles.line}><span className={styles.lineText}>{line}</span>{more && index === title.length - 1 ? <span className={styles.more}> {more}</span> : null}</FanText>)}
    </span>
    <FanIcon icon={ChevronRight} size={20} />
  </button>;
}
