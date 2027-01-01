"use client";
import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanListRow } from "@/components/fan-ui/fan-item-row";
import { ArrowRight } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import type { AppLocale } from "@/i18n/locales";
import { MyPostsSheet } from "./my-posts-sheet";
import { useMyPosts } from "./use-my-posts";
import styles from "./my-posts.module.css";

/** The creator's line at the top of 일상. A fan, a visitor and an operator get nothing, not even the space. */
export function MyPostsLine({ locale, className }: { locale: AppLocale; className?: string }) {
  const mine = useMyPosts(locale);
  const [open, setOpen] = useState(false);
  const data = mine.data?.creator ? mine.data : undefined;
  if (!data) return null;
  const t = dailyCopy(locale), waiting = data.counts.pending;
  return <div className={[styles.lineRow, className ?? ""].join(" ")} data-figma-node="141:638 141:645 141:654 141:679">
    <FanListRow chevron className={[styles.line, waiting > 0 ? styles.lineWaiting : ""].join(" ")} onClick={() => { setOpen(true); void mine.reload(); }} figmaNode="141:639 141:646">
      <FanText role="item">{t(waiting > 0 ? "mineWaiting" : "mineTitle")}</FanText>
      {waiting > 0 && <FanText role="item" className={styles.waiting}>{waiting}</FanText>}
    </FanListRow>
    {open && <MyPostsSheet mine={mine} data={data} locale={locale} onClose={() => setOpen(false)} />}
  </div>;
}

/** On a post opened from 일상: the way into that post's items, on the creator's own posts only. */
export function MyPostEntry({ slug, noticeSlug, locale }: { slug: string; noticeSlug: string; locale: AppLocale }) {
  const mine = useMyPosts(locale);
  const [open, setOpen] = useState(false);
  const data = mine.data?.creator ? mine.data : undefined;
  const post = data?.posts.find(entry => entry.celebritySlug === slug && entry.slug === noticeSlug);
  if (!data || !post) return null;
  return <span className={styles.entry}>
    <FanAction variant="text" size="sm" onClick={() => setOpen(true)} trailingIcon={<FanIcon icon={ArrowRight} size={16} />}>{dailyCopy(locale)("checkTitle")}</FanAction>
    {open && <MyPostsSheet mine={mine} data={data} locale={locale} startPost={post.id} onClose={() => setOpen(false)} />}
  </span>;
}
