"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { Route } from "next";
import { ArrowRight, SquarePlay } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { MediaFill } from "@/components/fan-ui/media-fill";
import { FanText } from "@/components/fan-ui/fan-text";
import { RewardIcon } from "@/components/fan-ui/reward-icon";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { dukjilText } from "@/features/dukjil/ui/dukjil-copy";
import { useGoodsMenu } from "@/features/groups/goods-menu";
import { seeAllLabel } from "@/features/groups/ui/group-directory";
import { useGroupResource } from "@/features/groups/ui/use-group-resource";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import {
  INSTAGRAM_COUNTS_AS_OF, PAST_EVENT_AD_IDS, PAST_EVENTS, pastEventsResponseSchema,
  type PastEventMetric, type PastEventViral, type PastEventsResponse,
} from "../domain";
import {
  pastEventDates, pastEventDetail, pastEventMetricParts,
  pastEventMetricText, pastEventTitle, pastEventsText,
} from "../copy";
import styles from "./past-events.module.css";

const parse = (value: unknown) => pastEventsResponseSchema.parse(value);
const usePastEvents = (locale: AppLocale) => useGroupResource(`/api/past-events?locale=${toContentLocale(locale)}`, parse);
const partnerHref = (locale: AppLocale) => `/pages/partners?locale=${locale}`;

type CardView = {
  key: string;
  endsAt: string;
  href: string | null;
  title: string;
  date: string;
  metrics: readonly PastEventMetric[];
  detail: string | null;
  cover: ReactNode;
  viral: PastEventViral | null;
};

function catalogCards(locale: AppLocale, data: PastEventsResponse): CardView[] {
  const live = new Map(data.events.map(event => [event.key, event]));
  return PAST_EVENTS.flatMap(event => {
    const current = live.get(event.key);
    if (!current) return [];
    return [{
      key: event.key,
      endsAt: event.endsOn,
      href: `${current.href}?locale=${locale}`,
      title: pastEventTitle(locale, event.key),
      date: pastEventDates(event.startsOn, event.endsOn),
      // 서버가 센 참여 수를 가장 크게, 공개 공지·게시물의 수치를 그 뒤에 둔다.
      metrics: current.count ? [current.count, ...event.facts] : event.facts,
      detail: pastEventDetail(locale, event.key),
      cover: <span className={styles.cover} data-count={event.images.length}>
        {event.images.map(image => <img key={image.src} src={image.src} alt="" width={640} height={480} loading="lazy" style={image.position ? { objectPosition: image.position } : undefined} />)}
      </span>,
      viral: event.viral ?? null,
    }];
  });
}

function otherCards(locale: AppLocale, data: PastEventsResponse): CardView[] {
  const day = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" });
  return data.others.map(item => {
    const endsAt = day.format(Date.parse(item.closesAt));
    return {
      key: item.key,
      endsAt,
      href: item.resultPath ? `${item.resultPath}?locale=${locale}` : null,
      title: item.title,
      date: dukjilText(locale, "luckyClosesAt", [endsAt.replaceAll("-", ".")]),
      metrics: [],
      detail: item.resultPath ? dukjilText(locale, "luckyResults") : null,
      // 등록한 경품 사진은 통째로 보이게(contain) 하고 남는 곳은 그 사진을 흐리게 깐다(MediaFill). 사진이 없으면 티켓 아이콘.
      cover: item.image
        ? <MediaFill src={item.image} className={styles.cover}><img src={item.image} alt="" width={640} height={480} loading="lazy" /></MediaFill>
        : <span className={`${styles.cover} ${styles.noPhoto}`}><RewardIcon kind="ticket" size={64} /></span>,
      viral: null,
    };
  });
}

/** 단위는 숫자에 붙인다(`58명`). 1만 이상은 `16K`. */
function numberParts(value: number, after: string) {
  const compact = value >= 10_000;
  return { value: compact ? Math.round(value / 100) / 10 : value, unit: `${compact ? "K" : ""}${after}` || undefined };
}

/** 가장 큰 수 하나(24/800)와 나머지 수(13)를 그린다. */
function Metrics({ locale, metrics }: { locale: AppLocale; metrics: readonly PastEventMetric[] }) {
  const [first, ...rest] = metrics;
  if (!first) return null;
  const [before, after] = pastEventMetricParts(locale, first.kind);
  return <span className={styles.metrics}>
    <span className={styles.primary} data-event-metric={first.kind}>
      {before.trim() ? <FanText role="label">{before.trim()}</FanText> : null}
      <FanNumber size="lg" locale={locale} {...numberParts(first.value, after.trim())} />
    </span>
    {rest.length ? <FanText role="meta" as="span">{rest.map(metric => pastEventMetricText(locale, metric.kind, metric.value)).join(" · ")}</FanText> : null}
  </span>;
}

/** 지난 이벤트 카드(사용자 11/29 "캐릭터 빼고 실제 이미지"): 위에 실제 사진·포스터 4:3, 아래 이름 → 날짜 → 대표 수 → 나머지. 숏츠가 있는 행사는 맨 아래 한 줄로 이어진다. */
function EventCard({ locale, card, index }: { locale: AppLocale; card: CardView; index: number }) {
  const body = <>
    {card.cover}
    <span className={styles.panel}>
      <FanText as="strong" role="item" className={styles.title}>{card.title}</FanText>
      <FanText as="span" role="meta">{card.date}</FanText>
      <Metrics locale={locale} metrics={card.metrics} />
      {card.detail ? <FanText as="span" role="meta" className={styles.detail}>{card.detail}</FanText> : null}
    </span>
  </>;
  return <li data-row className={styles.item} style={{ "--enter-index": Math.min(index, 8) } as CSSProperties}>
    <FanSurface as="div" appearance="list" className={styles.card} data-past-event={card.key}>
      {card.href
        ? <Link className={styles.main} href={card.href as Route} data-past-event-link={card.key}>{body}</Link>
        : <div className={styles.main}>{body}</div>}
      {card.viral ? <ViralLink locale={locale} eventKey={card.key} viral={card.viral} /> : null}
    </FanSurface>
  </li>;
}

/** 그 이벤트의 바이럴 숏츠 보기. 숏츠 보기 화면의 영상이면 그 화면으로, 아니면 원본 게시물을 새 창으로(외부 링크의 UTM·클릭 집계는 공통 추적기가 붙인다). */
function ViralLink({ locale, eventKey, viral }: { locale: AppLocale; eventKey: string; viral: PastEventViral }) {
  const viewer = viral.viewerVideoId !== undefined;
  const href = viewer ? `/shorts?video=${encodeURIComponent(viral.viewerVideoId!)}&locale=${locale}` : viral.href;
  return <Link className={styles.viral} href={href as Route} data-past-event-viral={eventKey}
    {...(viral.ad ? { "data-ad-banner": viral.ad.id, "data-ad-advertiser": viral.ad.advertiser, "data-ad-placement": "past_events_video" } : {})}
    {...(viewer ? {} : { target: "_blank", rel: "noopener noreferrer", "data-outbound-placement": "content", "data-outbound-kind": "social" })}>
    <span className={styles.viralMain}>
      <FanIcon icon={SquarePlay} size={16} />
      <FanText as="span" role="label" className={styles.viralLabel}>{pastEventsText(locale, "watchViral")}</FanText>
    </span>
    {viral.ad ? <FanText as="span" role="meta" className={styles.adMark}>{pastEventsText(locale, "ad")}</FanText> : null}
  </Link>;
}

function Failure({ locale, retry }: { locale: AppLocale; retry: () => void }) {
  return <FanState inline compact kind="error" title={pastEventsText(locale, "loadError")}
    actions={<FanAction variant="text" onClick={retry}>{pastEventsText(locale, "retry")}</FanAction>} />;
}

const asOfNote = (locale: AppLocale) => pastEventsText(locale, "instagramAsOf").replace("{date}", INSTAGRAM_COUNTS_AS_OF);

/** 지난 이벤트 전체 격자(굿즈 탭·전체 이벤트). 목록의 행사는 늘 모두 보이고, 그 밖의 마감 회차는 전체 보기에서 편다. `compact`(굿즈 탭, 대표 11/30 "-20%")는 1024+ 에서 카드를 한 열 더 놓아 작게 한다. */
export function PastEventsGrid({ locale, compact = false }: { locale: AppLocale; compact?: boolean }) {
  const events = usePastEvents(locale);
  const [expanded, setExpanded] = useState(false);
  const title = pastEventsText(locale, "past");
  const catalog = events.data ? catalogCards(locale, events.data) : [];
  const others = events.data ? otherCards(locale, events.data) : [];
  const cards = (expanded ? [...catalog, ...others] : catalog)
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt));
  return <section className={styles.section} aria-label={title} data-past-events data-compact={compact || undefined}>
    <div className={styles.head}>
      <FanSectionHeader title={title} />
      {others.length ? <FanSectionLink expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? pastEventsText(locale, "showLess") : seeAllLabel[locale]}</FanSectionLink> : null}
    </div>
    {events.error ? <Failure locale={locale} retry={events.retry} />
      : !events.data ? <ul className={styles.grid} aria-busy="true">{PAST_EVENTS.map(event => <li data-row key={event.key}><FanSkeleton shape="block" width="100%" height={320} /></li>)}</ul>
      : <ul className={styles.grid}>{cards.map((card, index) => <EventCard key={card.key} locale={locale} card={card} index={index} />)}</ul>}
    {events.data ? <FanText as="p" role="meta" className={styles.asOf}>{asOfNote(locale)}</FanText> : null}
  </section>;
}

/** 홈의 지난 이벤트 줄. 굿즈 메뉴가 켜진 환경에서만 그린다. */
export function HomePastEvents({ locale }: { locale: AppLocale }) {
  return useGoodsMenu() ? <PastEventsRail locale={locale} /> : null;
}

function PastEventsRail({ locale }: { locale: AppLocale }) {
  const events = usePastEvents(locale);
  const title = pastEventsText(locale, "past");
  return <section className={styles.railSection} aria-label={title} data-home-past-events>
    <FanSectionHeader title={title} action={{ href: `/events?locale=${locale}`, label: seeAllLabel[locale] }} />
    {events.error ? <Failure locale={locale} retry={events.retry} />
      : !events.data ? <FanSkeleton shape="block" width="100%" height={320} />
      : <FanScrollRow locale={locale} label={title} className={styles.eventRail}>
        {catalogCards(locale, events.data).map((card, index) => <EventCard key={card.key} locale={locale} card={card} index={index} />)}
      </FanScrollRow>}
    {events.data ? <FanText as="p" role="meta" className={styles.asOf}>{asOfNote(locale)}</FanText> : null}
  </section>;
}

/** 광고주가 문의할 수 있는 한 줄 띠(사용자 11/29 "브랜드 협업, 의도를 모르겠다" → 한 줄). */
export function PartnerStrip({ locale }: { locale: AppLocale }) {
  return <Link className={styles.partner} href={partnerHref(locale) as Route} data-ad-slot="wide" data-ad-banner={PAST_EVENT_AD_IDS.inquiryStrip} data-ad-placement="past_events_partner">
    <FanText as="strong" role="item">{pastEventsText(locale, "inquire")}</FanText>
    <FanIcon icon={ArrowRight} size={20} />
  </Link>;
}
