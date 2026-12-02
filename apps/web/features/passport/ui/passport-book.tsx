"use client";
import Image from "next/image";
import type { ReactNode } from "react";
import { FanText } from "@/components/fan-ui/fan-text";
import paper from "@/components/fan-ui/passport-paper.module.css";
import styles from "./passport-book.module.css";

export const shortFanId = (id: string) => id.slice(0, 8).toUpperCase();

/** 패스포트 상세의 덕질 기록 장: 여권 표지 띠(휴대폰은 위, 1024px부터 왼쪽 제본) 옆에 종이 한 장. 표지 띠에 장 이름(label)을 금박처럼 찍고, 인적 사항은 위 여권 카드가 맡는다. */
export function PassportBook({ label, fanId, children }: { label: string; fanId: string; children: ReactNode }) {
  return <section className={`${paper.palette} ${styles.book}`} aria-label={label} data-passport-book>
    <div className={styles.cover} aria-hidden="true"><i className={styles.logo} /><FanText as="strong" role="item">{label}</FanText><span className={styles.coverNo} dir="ltr">No. {shortFanId(fanId)}</span></div>
    <div className={styles.stampLeaf}>
      <Image className={styles.watermark} src="/images/passport/kyaa-seal.png" alt="" width={220} height={220} aria-hidden="true" />
      {children}
    </div>
  </section>;
}
