"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSyncExternalStore } from "react";

import { paginationCopy } from "@/i18n/catalogs/common__pagination";
import type { AppLocale } from "@/i18n/locales";
import styles from "./fan-pagination.module.css";

const NARROW = "(max-width: 767px)";
const subscribe = (changed: () => void) => {
  const media = window.matchMedia?.(NARROW);
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
};
const isNarrow = () => Boolean(window.matchMedia?.(NARROW).matches);

/** The fixed block of page numbers that holds `page`: 1–10, 11–20 …, cut at the last page. */
export function pageBlock(page: number, pageCount: number, size: number) {
  const first = Math.floor((page - 1) / size) * size + 1;
  const last = Math.max(page, Math.min(first + size - 1, pageCount));
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** Numbered list pages. The numbers stay put while moving inside a block (10 wide, 5 below 768px);
 * `이전`·`다음` show only when there is another block and open its nearest page. Below 768px the words stay only where
 * both fit beside five numbers in one line at 360px (Korean, Japanese); longer ones become arrows with the same names. */
export function FanPagination({ page, pageCount, onPage, locale, label }: Readonly<{
  page: number; pageCount: number; onPage: (page: number) => void; locale: AppLocale; label: string;
}>) {
  const narrow = useSyncExternalStore(subscribe, isNarrow, () => false), size = narrow ? 5 : 10;
  const numbers = pageBlock(page, pageCount, size), first = numbers[0]!, last = numbers[numbers.length - 1]!;
  const copy = paginationCopy(locale), arrows = narrow && (copy.previous + copy.next).length > 4;
  return <nav className={styles.pagination} aria-label={label} data-fan-pagination>
    {first > 1 && <button type="button" aria-label={arrows ? copy.previous : undefined} onClick={() => onPage(first - 1)}>{arrows ? <ChevronLeft size={20} aria-hidden="true" /> : copy.previous}</button>}
    {numbers.map(number => <button type="button" key={number} className={styles.number} aria-current={number === page ? "page" : undefined} onClick={() => { if (number !== page) onPage(number); }}>{number}</button>)}
    {last < pageCount && <button type="button" aria-label={arrows ? copy.next : undefined} onClick={() => onPage(last + 1)}>{arrows ? <ChevronRight size={20} aria-hidden="true" /> : copy.next}</button>}
  </nav>;
}
