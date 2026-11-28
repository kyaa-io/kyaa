"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { Route } from "next";
import { ArrowRight } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { RewardIcon } from "@/components/fan-ui/reward-icon";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { dukjilText } from "@/features/dukjil/ui/dukjil-copy";
import { useGoodsMenu } from "@/features/groups/goods-menu";
import { seeAllLabel } from "@/features/groups/ui/group-directory";
import { useGroupResource } from "@/features/groups/ui/use-group-resource";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import {
  BRAND_VIDEOS, INSTAGRAM_COUNTS_AS_OF, PAST_EVENTS, pastEventsResponseSchema,
  type PastEventMetric, type PastEventsResponse,
} from "../domain";
import {
  brandVideoTitle, pastEventDates, pastEventDetail, pastEventMetricParts,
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
  art: ReactNode;
  tone?: CSSProperties;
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
      art: <img src={event.art} alt="" width={640} height={640} loading="lazy" />,
      tone: { "--event-backdrop": event.tone.backdrop, "--event-panel": event.tone.panel } as CSSProperties,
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
      art: item.image ? <img className={styles.prize} src={item.image} alt="" width={640} height={640} loading="lazy" />
        : <RewardIcon kind="ticket" className={styles.prize} size={96} />,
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

/** 지난 이벤트 일러스트 카드(대표 11/28 195108): 캐릭터가 옅은 글 판에 걸쳐 서고, 오른쪽 아래 둥근 화살표. */
function EventCard({ locale, card, index }: { locale: AppLocale; card: CardView; index: number }) {
  const body = <>
    <span className={styles.art}>{card.art}</span>
    <span className={styles.panel}>
      <FanText as="strong" role="item" className={styles.title}>{card.title}</FanText>
      <FanText as="span" role="meta">{card.date}</FanText>
      <Metrics locale={locale} metrics={card.metrics} />
      {card.detail ? <FanText as="span" role="meta" className={styles.detail}>{card.detail}</FanText> : null}
      {card.href ? <span className={styles.arrow} aria-hidden="true"><FanIcon icon={ArrowRight} size={20} /></span> : null}
    </span>
  </>;
  return <li data-row className={styles.item} style={{ "--enter-index": Math.min(index, 8) } as CSSProperties}>
    {card.href
      ? <Link className={styles.card} style={card.tone} href={card.href as Route} data-past-event={card.key}>{body}</Link>
      : <div className={styles.card} style={card.tone} data-past-event={card.key}>{body}</div>}
  </li>;
}

function Failure({ locale, retry }: { locale: AppLocale; retry: () => void }) {
  return <FanState inline compact kind="error" title={pastEventsText(locale, "loadError")}
    actions={<FanAction variant="text" onClick={retry}>{pastEventsText(locale, "retry")}</FanAction>} />;
}

const asOfNote = (locale: AppLocale) => pastEventsText(locale, "instagramAsOf").replace("{date}", INSTAGRAM_COUNTS_AS_OF);

/** 지난 이벤트 전체 격자(굿즈 탭·전체 이벤트). 목록의 행사는 늘 모두 보이고, 그 밖의 마감 회차는 전체 보기에서 편다. */
export function PastEventsGrid({ locale }: { locale: AppLocale }) {
  const events = usePastEvents(locale);
  const [expanded, setExpanded] = useState(false);
  const title = pastEventsText(locale, "past");
  const catalog = events.data ? catalogCards(locale, events.data) : [];
  const others = events.data ? otherCards(locale, events.data) : [];
  const cards = (expanded ? [...catalog, ...others] : catalog)
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt));
  return <section className={styles.section} aria-label={title} data-past-events>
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

/** 크리에이터 콜라보·브랜드 라이브·인스타 홍보물과 광고 자리(대표 11/28 195106). 외부 링크의 UTM·클릭 집계는 공통 추적기가 붙인다. */
export function BrandShorts({ locale }: { locale: AppLocale }) {
  const title = pastEventsText(locale, "viral");
  return <section className={styles.railSection} aria-label={title} data-brand-shorts>
    <FanSectionHeader title={title} />
    <FanScrollRow locale={locale} label={title} className={styles.videoRail}>
      {BRAND_VIDEOS.map(video => {
        const external = video.href.startsWith("https://");
        const name = brandVideoTitle(locale, video.key);
        const body = <>
          <span className={styles.media}>
            <img src={video.image} alt="" width={640} height={800} loading="lazy" />
            {video.ad ? <FanTag tone="neutral" className={styles.adTag}>{pastEventsText(locale, "ad")}</FanTag> : null}
          </span>
          <FanText as="strong" role="item" className={styles.videoTitle}>{name}</FanText>
          <FanText as="span" role="meta">{[video.platform, ...video.metrics.map(metric => pastEventMetricText(locale, metric.kind, metric.value))].join(" · ")}</FanText>
        </>;
        return <li data-row key={video.key}>
          <Link className={styles.video} href={(external ? video.href : `${video.href}?locale=${locale}`) as Route} data-brand-video={video.key}
            {...(external ? { target: "_blank", rel: "noopener noreferrer", "data-outbound-placement": "content", "data-outbound-kind": "social" } : {})}>{body}</Link>
        </li>;
      })}
      <li data-row>
        <Link className={styles.video} href={partnerHref(locale) as Route} data-ad-slot="short">
          <span className={`${styles.media} ${styles.slotMedia}`}>
            <img src="/images/past-events/ad-slot.webp" alt="" width={640} height={640} loading="lazy" />
          </span>
          <FanText as="strong" role="item" className={styles.videoTitle}>{pastEventsText(locale, "adSlot")}</FanText>
          <FanText as="span" role="meta">{pastEventsText(locale, "inquire")}</FanText>
        </Link>
      </li>
    </FanScrollRow>
  </section>;
}

/** 광고주가 보고 협의할 수 있게 비워 둔 가로 광고 자리. */
export function PartnerSlot({ locale }: { locale: AppLocale }) {
  const title = pastEventsText(locale, "partner");
  return <section className={styles.section} aria-label={title} data-ad-slot="wide">
    <FanSectionHeader title={title} />
    <div className={styles.partner}>
      <img src="/images/past-events/ad-slot.webp" alt="" width={640} height={640} loading="lazy" />
      <div className={styles.partnerCopy}>
        <FanText as="strong" role="item">{pastEventsText(locale, "adSlot")}</FanText>
        <FanAction variant="secondary" href={partnerHref(locale)}>{pastEventsText(locale, "inquire")}</FanAction>
      </div>
    </div>
  </section>;
}
