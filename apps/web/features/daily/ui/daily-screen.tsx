"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanAvatarRail } from "@/components/fan-ui/fan-avatar-rail";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { LayoutGrid } from "@/components/fan-ui/fan-icons";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanText } from "@/components/fan-ui/fan-text";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { dailyCategoryOrder, type ItemCategory } from "@/features/post-items/domain/post-items";
import { kindName } from "@/features/post-items/ui/post-items";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { type AppLocale, toContentLocale } from "@/i18n/locales";
import { dailyPageSchema, type DailyCreator, type DailyPage } from "../domain/daily";
import { DailyPostItem } from "./daily-post";
import { MyPostsLine } from "./my-posts";
import styles from "./daily.module.css";

/** 시안의 얼굴 자리(390 106:312 · 1440 106:532)와 카드 자리(390 132:4190 · 1440 132:4577). 자리마다 하나씩 견준다. */
const FACE_NODES = ["106:316 106:536", "106:317 106:537", "106:318 106:538"];
const CARD_NODES = ["132:4382 132:4976", "132:4416 132:5006", "132:4450 132:5040", "132:4484 132:5074", "132:4514 132:5104", "132:4544 132:5134"];
const parsePage = (value: unknown) => dailyPageSchema.parse(value);
/** How many pages each list had open, so going back draws the same length again and the browser can return to the same place. */
const opened = new Map<string, number>();

type ListProps = { locale: AppLocale; creator: string | null; category: ItemCategory | null; returnTo: string; onFirstPage: (page: DailyPage | "failed", list: string) => void };

function Skeletons({ locale }: { locale: AppLocale }) {
  return <>{[0, 1, 2, 3, 4, 5].map(key => <li key={key} className={styles.post} data-row="" data-daily-post="" aria-busy="true">
    <div className={styles.media}><FanSkeleton shape="block" className={styles.skeletonPicture} /></div>
    <div className={styles.lead}><FanSkeleton width={120} height={16} /></div>
    <div className={styles.author}>{key === 0 && <FanSkeletonStatus locale={locale} />}<FanSkeleton shape="circle" width={24} height={24} /><FanSkeleton width={64} height={16} /></div>
  </li>)}</>;
}

/** One page of the list. The next page mounts under it when its end comes near the screen. */
function DailyPageCards({ cursor, index, ...props }: ListProps & { cursor: string | null; index: number }) {
  const { locale, creator, category, returnTo, onFirstPage } = props;
  const key = `${locale}:${creator ?? ""}:${category ?? ""}`;
  const query = new URLSearchParams({ locale: toContentLocale(locale), ...(creator ? { creator } : {}), ...(category ? { category } : {}), ...(cursor ? { cursor } : {}), ...(category && !cursor ? { total: "1" } : {}) });
  const page = useCommunityResource(`/api/daily?${query}`, parsePage);
  const [next, setNext] = useState(() => (opened.get(key) ?? 1) > index + 1);
  const end = useRef<HTMLLIElement>(null);
  const data = page.state.status === "ready" ? page.state.data : null;
  const nextCursor = data?.nextCursor ?? null, failed = page.state.status === "error";
  useEffect(() => { if (index === 0 && (data || failed)) onFirstPage(data ?? "failed", `${creator ?? "all"}:${category ?? "all"}`); }, [data, failed, index, creator, category, onFirstPage]);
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
    <FanState kind="empty" title={t("empty")} action={creator || category ? { label: t("viewAll"), href: `/daily?locale=${locale}` } : { label: t("viewFanpage"), href: `/celebrities?locale=${locale}` }} />
  </li>;
  return <>
    {data.posts.map((post, at) => <DailyPostItem key={post.id} figmaNode={index === 0 ? CARD_NODES[at] : undefined} post={post} locale={locale} returnTo={returnTo} category={category} />)}
    {nextCursor && (next ? <DailyPageCards {...props} cursor={nextCursor} index={index + 1} /> : <li ref={end} className={styles.end} data-row="" aria-hidden="true" />)}
  </>;
}

/** The 일상 tab: what it is, the creators who have a post here, the kinds of things in the posts, then the posts, newest first. */
export function DailyScreen({ locale, creator, category }: { locale: AppLocale; creator: string | null; category: ItemCategory | null }) {
  const t = dailyCopy(locale);
  const [creators, setCreators] = useState<DailyCreator[] | "failed" | null>(null);
  /** How many posts the chosen kind has, kept with the list it was counted for so a new filter never shows the old number. */
  const [counted, setCounted] = useState<{ list: string; total: number | null } | null>(null);
  const list = `${creator ?? "all"}:${category ?? "all"}`;
  const total = counted?.list === list ? counted.total : undefined;
  const onFirstPage = useCallback((page: DailyPage | "failed", of: string) => {
    setCreators(page === "failed" ? "failed" : page.creators);
    setCounted({ list: of, total: page === "failed" ? null : page.total ?? null });
  }, []);
  const faces = Array.isArray(creators) ? creators : [];
  const href = (slug: string | null, kind: ItemCategory | null) => `/daily?${slug ? `creator=${slug}&` : ""}${kind ? `category=${kind}&` : ""}locale=${locale}`;
  return <div className={styles.screen} data-daily-screen="">
    <div className={styles.title}><FanHeading as="h1">{t("title")}</FanHeading></div>
    <MyPostsLine locale={locale} className={styles.full} />
    <div className={`${styles.introRow} ${styles.full}`} data-figma-node="132:3043 132:3428 132:4192 132:4579 132:6094 132:6181">
      <section className={styles.intro} aria-labelledby="daily-intro" data-block="daily-intro" data-daily-intro="" data-figma-node="132:4193 132:4580">
        <FanHeading as="h2" id="daily-intro" variant="personal-page">{t("introTitle")}</FanHeading>
        <FanText as="p" role="body">{t("introBody")}</FanText>
      </section>
    </div>
    {/* 390 은 얼굴 28 칩 한 줄, 768부터는 얼굴 줄. 한쪽은 CSS 로 감춰 읽기 도구에도 하나만 남는다. */}
    {(!Array.isArray(creators) || creators.length > 1) && <div className={`${styles.faces} ${styles.full}`} data-figma-node="132:3045 132:4194 132:6096">
      {creators === null ? <FanSkeleton shape="block" height={44} /> : <FanTabs variant="chip" label={t("title")} current={creator ?? "all"} items={[{ key: "all", label: t("all"), href: href(null, category), figmaNode: "132:4195" },
        ...faces.map(entry => ({ key: entry.slug, href: href(entry.slug, category), label: <span className={styles.faceChip}>
          <CreatorAvatar slug={entry.slug} src={entry.image} size={28} photos={undefined} />{creatorName(entry.slug, locale, entry.name)}
        </span> }))]} />}
    </div>}
    {(!Array.isArray(creators) || creators.length > 1) && <div className={`${styles.rail} ${styles.full}`} data-figma-node="132:3430 132:4581 132:6183">
      <FanAvatarRail locale={locale} label={t("title")} current={creator ?? "all"} loading={creators === null ? 3 : 0}
        items={[{ key: "all", name: t("all"), icon: <FanIcon icon={LayoutGrid} size={20} />, href: href(null, category), figmaNode: "106:315 106:535 132:4582" },
          ...faces.map((entry, at) => ({ key: entry.slug, name: creatorName(entry.slug, locale, entry.name), image: { slug: entry.slug, src: entry.image }, href: href(entry.slug, category), figmaNode: FACE_NODES[at] }))]} />
    </div>}
    <div className={`${styles.kinds} ${styles.full}`} data-figma-node="132:3050 132:3435 132:4199 132:4586 132:6101 132:6188">
      <FanTabs variant="chip" label={t("kinds")} current={category ?? "all"} items={[{ key: "all", label: t("all"), href: href(creator, null), figmaNode: "132:4200 132:4587" },
        ...dailyCategoryOrder.map(kind => ({ key: kind, label: kindName(kind, locale), href: href(creator, kind) }))]} />
    </div>
    {/* The line stays in the page on 전체 too, empty, so a screen reader hears the number when a kind is chosen. */}
    <div role="status" className={category && total !== null ? `${styles.count} ${styles.full}` : undefined} data-daily-count="" data-figma-node="132:4574 132:5258">
      {category && (total === undefined ? <FanSkeleton width={64} height={16} /> : total !== null && <FanText role="meta" data-figma-node="132:4575 132:5259">{t("count", total)}</FanText>)}
    </div>
    <ul className={`${styles.list} ${styles.full}`} data-figma-node="132:3056 132:3441 132:4205 132:4592 132:6175 132:6194"><DailyPageCards key={list} index={0} cursor={null} locale={locale} creator={creator} category={category} returnTo={href(creator, category)} onFirstPage={onFirstPage} /></ul>
  </div>;
}
