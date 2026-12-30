"use client";
import { useEffect, useRef, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanAvatarRail } from "@/components/fan-ui/fan-avatar-rail";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { LayoutGrid } from "@/components/fan-ui/fan-icons";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { type AppLocale, toContentLocale } from "@/i18n/locales";
import { dailyPageSchema, type DailyCreator } from "../domain/daily";
import { DailyPostItem } from "./daily-post";
import { useMasonry } from "./use-masonry";
import styles from "./daily.module.css";

/** 시안의 얼굴·카드 자리(390 85:178 · 1440 85:1083). 자리마다 하나씩 견준다. */
const FACE_NODES = ["85:208 85:1087", "85:212 85:1088", "85:216 85:1089"];
const CARD_NODES = ["85:221 85:1092", "85:1102", "85:1108", "85:1103", "85:1098"];
const parsePage = (value: unknown) => dailyPageSchema.parse(value);
/** How many pages each list had open, so going back draws the same length again and the browser can return to the same place. */
const opened = new Map<string, number>();

type ListProps = { locale: AppLocale; creator: string | null; returnTo: string; onCreators: (creators: DailyCreator[] | "failed") => void };

function Skeletons({ locale }: { locale: AppLocale }) {
  return <>{[0, 1, 2, 3].map(key => <li key={key} className={styles.post} data-row="" data-daily-post="" aria-busy="true">
    <div className={styles.author}>{key === 0 && <FanSkeletonStatus locale={locale} />}<FanSkeleton shape="circle" width={32} height={32} /><FanSkeleton width={120} height={16} /></div>
    <div className={styles.media}><FanSkeleton shape="block" className={styles.skeletonPicture} /></div>
    <p className={styles.text}><FanSkeleton width="72%" height={16} /></p>
  </li>)}</>;
}

/** One page of the list. The next page mounts under it when its end comes near the screen. */
function DailyPageCards({ cursor, index, ...props }: ListProps & { cursor: string | null; index: number }) {
  const { locale, creator, returnTo, onCreators } = props;
  const key = `${locale}:${creator ?? ""}`;
  const query = new URLSearchParams({ locale: toContentLocale(locale), ...(creator ? { creator } : {}), ...(cursor ? { cursor } : {}) });
  const page = useCommunityResource(`/api/daily?${query}`, parsePage);
  const [next, setNext] = useState(() => (opened.get(key) ?? 1) > index + 1);
  const end = useRef<HTMLLIElement>(null);
  const data = page.state.status === "ready" ? page.state.data : null;
  const nextCursor = data?.nextCursor ?? null, failed = page.state.status === "error";
  useEffect(() => { if (index === 0 && (data || failed)) onCreators(data ? data.creators : "failed"); }, [data, failed, index, onCreators]);
  useEffect(() => {
    const node = end.current;
    if (!node || next || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { opened.set(key, index + 2); setNext(true); } }, { rootMargin: "800px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [nextCursor, next, key, index]);
  const t = dailyCopy(locale);
  if (page.state.status === "loading") return <Skeletons locale={locale} />;
  if (!data) return <li className={styles.state} data-row=""><FanState kind="error" inline compact className={styles.error} title={t("failed")} actions={<FanAction variant="neutral" size="sm" onClick={page.retry}>{contentCopy(locale).retry}</FanAction>} /></li>;
  if (index === 0 && data.posts.length === 0 && !nextCursor) return <li className={styles.state} data-row="">
    <FanState kind="empty" title={t("empty")} action={creator ? { label: t("viewAll"), href: `/daily?locale=${locale}` } : { label: t("viewFanpage"), href: `/celebrities?locale=${locale}` }} />
  </li>;
  return <>
    {data.posts.map((post, at) => <DailyPostItem key={post.id} figmaNode={index === 0 ? CARD_NODES[at] : undefined} post={post} locale={locale} returnTo={returnTo} />)}
    {nextCursor && (next ? <DailyPageCards {...props} cursor={nextCursor} index={index + 1} /> : <li ref={end} className={styles.end} data-row="" aria-hidden="true" />)}
  </>;
}

/** The 일상 tab: official posts with items, newest first, under a row of the creators who have one. */
export function DailyScreen({ locale, creator }: { locale: AppLocale; creator: string | null }) {
  const t = dailyCopy(locale);
  const [creators, setCreators] = useState<DailyCreator[] | "failed" | null>(null);
  const faces = Array.isArray(creators) ? creators : [];
  const list = useMasonry();
  const href = (slug: string | null) => `/daily?${slug ? `creator=${slug}&` : ""}locale=${locale}`;
  return <div className={styles.screen} data-daily-screen="" data-figma-node={creator ? "88:1311 88:1438" : undefined}>
    <div className={styles.title}><FanHeading as="h1">{t("title")}</FanHeading></div>
    {(!Array.isArray(creators) || creators.length > 1) && <div className={styles.rail} data-figma-node="85:198 85:1085">
      <FanAvatarRail locale={locale} label={t("title")} current={creator ?? "all"} loading={creators === null ? 3 : 0}
        items={[{ key: "all", name: t("all"), icon: <FanIcon icon={LayoutGrid} size={20} />, href: href(null), figmaNode: "85:199 85:1086", nameFigmaNode: "I85:199;84:194 I85:1086;84:194" },
          ...faces.map((entry, at) => ({ key: entry.slug, name: creatorName(entry.slug, locale, entry.name), image: { slug: entry.slug, src: entry.image }, href: href(entry.slug), figmaNode: FACE_NODES[at] }))]} />
    </div>}
    <ul ref={list} className={styles.list} data-figma-node="85:220 85:1090"><DailyPageCards key={creator ?? "all"} index={0} cursor={null} locale={locale} creator={creator} returnTo={href(creator)} onCreators={setCreators} /></ul>
  </div>;
}
