"use client";
import type { ReactNode } from "react";
import paper from "@/components/fan-ui/passport-paper.module.css";
import styles from "./passport-book.module.css";

export const shortFanId = (id: string) => id.slice(0, 8).toUpperCase();

/** 패스포트 상세의 덕질 기록 장: 위 여권 정보 아래에 1px 선으로 이어지는 같은 카드 안의 한 구역. 장 이름(label)과 쪽 넘김은 미션북 쪽 머리 줄이 그린다. */
export function PassportBook({ label, children }: { label: string; children: ReactNode }) {
  return <section className={`${paper.palette} ${styles.book}`} aria-label={label} data-passport-book data-floating-dm-avoid="">{children}</section>;
}
