"use client";
import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { useFanWide } from "@/components/fan-ui/fan-dialog";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { type AppLocale, toContentLocale } from "@/i18n/locales";
import type { ItemCategory } from "@/features/post-items/domain/post-items";
import { dailyPageSchema } from "../domain/daily";
import { DailyPostItem } from "./daily-post";
import styles from "./daily.module.css";

const parsePage = (value: unknown) => dailyPageSchema.parse(value);
const CHIPS = ["fashion", "beauty", "food", "place"] as const satisfies readonly ItemCategory[];

type PageProps = { locale: AppLocale; category: ItemCategory | null; grid: boolean; returnTo: string };

/** One page of the feed, drawn as items of the one list; "more" mounts the next page under it. */
function DailyPageCards({ cursor, ...props }: PageProps & { cursor: string | null }) {
  const { locale, category, grid, returnTo } = props;
  const query = new URLSearchParams({ locale: toContentLocale(locale), ...(category ? { category } : {}), ...(cursor ? { cursor } : {}) });
  const page = useCommunityResource(`/api/daily?${query}`, parsePage);
  const [next, setNext] = useState(false);
  const t = dailyCopy(locale);
  if (page.state.status === "loading") return <li className={styles.row} data-row="" aria-busy="true">
    <FanSkeletonStatus locale={locale} />
    <ul className={styles.list} aria-hidden="true">{(grid ? [0, 1, 2] : [0]).map(key => <li key={key} className={styles.post} data-row="">
      <div className={styles.author}><FanSkeleton shape="circle" width={32} height={32} /><FanSkeleton width={120} height={16} /></div>
      <div className={styles.photo}><FanSkeleton shape="block" className={styles.skeletonPhoto} /></div>
      <FanSkeleton width="72%" height={16} />
    </li>)}</ul>
  </li>;
  if (page.state.status === "error") return <li className={styles.row} data-row="">
    <FanSurface as="div" className={styles.errorBox}><FanState kind="error" inline compact title={t("failed")} actions={<FanAction variant="neutral" size="sm" onClick={page.retry}>{contentCopy(locale).retry}</FanAction>} /></FanSurface>
  </li>;
  const { posts, nextCursor } = page.state.data;
  if (!cursor && posts.length === 0 && !nextCursor) return <li className={styles.row} data-row=""><FanSurface as="div" className={styles.emptyBox}><FanState kind="empty" title={t("empty")} /></FanSurface></li>;
  return <>
    {posts.map(post => <DailyPostItem key={post.id} post={post} locale={locale} grid={grid} returnTo={returnTo} />)}
    {nextCursor && (next ? <DailyPageCards {...props} cursor={nextCursor} />
      : <li className={`${styles.row} ${styles.more}`} data-row=""><FanAction variant="neutral" onClick={() => setNext(true)}>{t("more")}</FanAction></li>)}
  </>;
}

/** The 일상 tab: official posts with items, newest first — one column below 1024px, a grid from there. */
export function DailyScreen({ locale, category }: { locale: AppLocale; category: ItemCategory | null }) {
  const grid = useFanWide();
  const t = dailyCopy(locale), items = postItemCopy(locale);
  const href = (key: ItemCategory | null) => `/daily?${key ? `category=${key}&` : ""}locale=${locale}`;
  return <div className={styles.screen} data-daily-screen="">
    <FanHeading as="h1">{t("title")}</FanHeading>
    <FanTabs variant="chip" label={t("title")} current={category ?? "all"} items={[{ key: "all", label: t("all"), href: href(null) }, ...CHIPS.map(key => ({ key, label: items(key), href: href(key) }))]} />
    <ul className={styles.list}><DailyPageCards key={category ?? "all"} cursor={null} locale={locale} category={category} grid={grid} returnTo={href(category)} /></ul>
  </div>;
}
