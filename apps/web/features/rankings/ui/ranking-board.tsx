"use client";

import { Suspense, use, useEffect, useRef, useState, type ReactNode } from "react";

import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { HOME_CREATOR_SLOTS } from "../domain/new-creators";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { FanAction } from "@/components/fan-ui/fan-action";
import { fanUiText } from "@/components/fan-ui/fan-ui-copy";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import row from "./ranking-rows.module.css";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import type { AppLocale } from "@/i18n/locales";
import { homeCreatorRankingSchema, homeFanRankingSchema, type HomeRankingPeriod } from "../domain/types";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { RowFace, CreatorRows, EmptyRows, FailedRows, FanRows, Foot, LoadingRows, MetricLine, MyRank, rankingUrl, useLiveRanking, type Live } from "./ranking-rows";
import { HOME_LIST_ROWS, homeFanListUrl, type RankingSeed } from "../domain/ranking-url";
import { markHomeRankingArrived } from "./home-ranking-arrival";
import { rankingsText } from "./rankings-copy";
import styles from "./ranking-board.module.css";

/** Rows a list shows, and the rows a signed-in list keeps (placeholders after the last real row). */
const LIST_ROWS = HOME_LIST_ROWS;
/** What the page request says about the reader. `fanSeed` is present only when it carried a sign-in cookie, and answers null when the server could not read that member. */
export type HomeRankingReader = { fanSeed?: Promise<RankingSeed | null>; signInCookie?: boolean };
const parseFans = (value: unknown) => homeFanRankingSchema.parse(value);
const parseCreators = (value: unknown) => homeCreatorRankingSchema.parse(value);

function List<T extends { computedAt: string | null; rows: readonly unknown[] }>({ locale, live, children }: { locale: AppLocale; live: Live<T>; children: (data: T) => ReactNode }) {
  if (live.state.status === "loading") return <LoadingRows count={LIST_ROWS} />;
  if (live.state.status === "error") return <FailedRows locale={locale} retry={live.retry} rows={LIST_ROWS} />;
  if (live.state.data.rows.length === 0) return <EmptyRows locale={locale} />;
  return <>{children(live.state.data)}</>;
}

/**
 * The ranking of the home page (ranking v3): 찐팬 and 크리에이터 by hearts, ten rows each, with today's biggest mover, movement, today's gain, the way to first
 * place and an opening row. Below 1024px one list at a time behind a 찐팬 | 크리에이터 segment; from 1024px both side by side, each filling half of the card's inner width.
 * Signed out: the rows the API gives and one way to sign in under the list (one for the pair on PC).
 */
export function RankingBoard({ locale, scope = "home-ranking", heading, includeNewCreators = false, fanSeed, signInCookie = false }: { includeNewCreators?: boolean; locale: AppLocale; scope?: string; heading?: ReactNode } & HomeRankingReader) {
  const auth = useByUsAuth();
  const guest = auth.ready && !auth.authenticated;
  const [period, setPeriod] = useState<HomeRankingPeriod>("all");
  const [tab, setTab] = useState<"fans" | "creators">("fans");
  const periods: readonly HomeRankingPeriod[] = ["day", "week", "all"];
  const label = { day: "rkPeriodDay", week: "rkPeriodWeek", all: "rkPeriodAll" } as const;
  return <>
    <div className={styles.head}>
      {heading}
      <FanTabs variant="segment" label={rankingsText(locale, "rkPeriodLabel")} current={period} items={periods.map((key) => ({ key, label: rankingsText(locale, label[key]), onSelect: () => setPeriod(key) }))} />
    </div>
    <div className={styles.tabs}>
      <FanTabs variant="segment" label={rankingsText(locale, "rkHomeTitle")} current={tab} items={[
        { key: "fans", label: rankingsText(locale, "rkHomeFans"), onSelect: () => setTab("fans") },
        { key: "creators", label: rankingsText(locale, "rkCreatorTabShort"), onSelect: () => setTab("creators") },
      ]} />
    </div>
    <div className={styles.columns}>
    <section className={styles.column} data-column="fans" data-active={tab === "fans"} aria-labelledby={`${scope}-fans`}>
      <FanHeading as="h3" id={`${scope}-fans`}>{rankingsText(locale, "rkHomeFans")}</FanHeading>
      {fanSeed
        ? <Suspense fallback={<FanPending locale={locale} period={period} />}><SeededFanPanel fanSeed={fanSeed} locale={locale} guest={guest} scope={scope} period={period} signInCookie={signInCookie} /></Suspense>
        : <FanPanel locale={locale} guest={guest} scope={scope} period={period} seed={null} signInCookie={signInCookie} />}
    </section>
    <section className={styles.column} data-column="creators" data-active={tab === "creators"} aria-labelledby={`${scope}-creators`}>
      <FanHeading as="h3" id={`${scope}-creators`}>{rankingsText(locale, "rkCreatorTabShort")}</FanHeading>
      <CreatorPanel includeNewCreators={includeNewCreators} locale={locale} guest={guest} scope={scope} period={period} />
    </section>
  </div></>;
}

type FanPanelProps = { locale: AppLocale; guest: boolean; scope: string; period: HomeRankingPeriod; signInCookie: boolean };

/** While the server reads the member's list: the loading list's own shape, with no name on it. */
function FanPending({ locale, period }: { locale: AppLocale; period: HomeRankingPeriod }) {
  return <>
    <MetricLine locale={locale} period={period} metric="stamps" computedAt={null} />
    <div className={styles.board}><LoadingRows count={LIST_ROWS} /></div>
  </>;
}

function SeededFanPanel({ fanSeed, ...props }: FanPanelProps & { fanSeed: Promise<RankingSeed | null> }) {
  return <FanPanel {...props} seed={use(fanSeed)} />;
}

function FanPanel({ locale, guest, scope, period, seed, signInCookie }: FanPanelProps & { seed: RankingSeed | null }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? LIST_ROWS : 5;
  // Rows that came with the page are already on screen, so they do not play the entrance.
  const entryRef = useRef(seed !== null);
  const live = useLiveRanking(homeFanListUrl(locale, period), parseFans, { seed, holdGuestRead: signInCookie });
  const data = live.state.status === "ready" ? live.state.data : null;
  const arrived = live.state.status !== "loading";
  useEffect(() => { if (arrived) markHomeRankingArrived(); }, [arrived]);
  return <>
    <MetricLine locale={locale} period={period} metric="stamps" computedAt={data?.computedAt ?? null} stale={data?.state === "stale"} />
    <div className={styles.board}>
      <List locale={locale} live={live}>{(ranking) => <FanRows key={period} entryRef={entryRef} locale={locale} ranking={ranking} metric="stamps" scope={scope} guest={guest} period={period} show={visible} />}</List>
      {data && data.rows.length > 5 && <FanAction variant="text" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{fanUiText(locale, expanded ? "collapse" : "showMore")}</FanAction>}
      {!guest && data?.me ? <Foot><MyRank locale={locale} ranking={data} metric="stamps" /></Foot> : null}
    </div>
  </>;
}

function CreatorPanel({ locale, guest, scope, period, includeNewCreators }: { includeNewCreators: boolean; locale: AppLocale; guest: boolean; scope: string; period: HomeRankingPeriod }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? LIST_ROWS : 5;
  const entryRef = useRef(false);
  const live = useLiveRanking(rankingUrl("creators", "likes", locale, LIST_ROWS, period) + (includeNewCreators ? "&includeNew=1" : ""), parseCreators);
  const data = live.state.status === "ready" ? live.state.data : null;
  const introductions = includeNewCreators ? data?.newCreators ?? [] : [];
  const slots = Math.min(visible, HOME_CREATOR_SLOTS - introductions.length);
  return <>
    <MetricLine locale={locale} period={period} metric="likes" computedAt={data?.computedAt ?? null} stale={data?.state === "stale"} />
    <div className={styles.board}>
      {data && introductions.length > 0 && data.rows.length === 0 ? null : (
        <List locale={locale} live={live}>{(ranking) => <CreatorRows key={period} entryRef={entryRef} locale={locale} ranking={ranking} metric="likes" scope={scope} challengeTag guest={guest} period={period} show={slots} />}</List>
      )}
      {data && data.rows.length > 5 && <FanAction variant="text" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{fanUiText(locale, expanded ? "collapse" : "showMore")}</FanAction>}
      {introductions.length > 0 && (
        <section className={styles.introductions} aria-labelledby={`${scope}-new-creators`}>
          <h4 className={row.caption} id={`${scope}-new-creators`}>{rankingsText(locale, "rkNewCreators")}</h4>
          <ul className={row.rows}>
            {introductions.map(({ slug, name, imageUrl }) => (
              <li key={slug} className={row.item} data-row="new-creator">
                <RowFace href={creatorHomeHref(slug, locale)}>
                  <FanTag tone="fan" className={styles.newBadge}>NEW</FanTag>
                  <CreatorAvatar slug={slug} size={28} src={imageUrl} photos={{ profile: null }} />
                  <span className={row.name} title={name}>{name}</span>
                  <FanText role="meta" className={styles.destination}>{rankingsText(locale, "rkGoFanpage")} ›</FanText>
                </RowFace>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  </>;
}
