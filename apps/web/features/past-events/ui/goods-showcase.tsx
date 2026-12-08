"use client";

import type { CSSProperties } from "react";
import type { Route } from "next";
import { Play } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import { SHOWCASE_SHORTS, SPONSOR_BRANDS } from "../domain";
import { pastEventsText, pastEventTitle, sponsorBrandLine, sponsorBrandRole } from "../copy";
import styles from "./goods-showcase.module.css";

const enter = (index: number) => ({ "--enter-index": Math.min(index, 8) }) as CSSProperties;

/**
 * 굿즈 탭 '출연 숏츠·릴스'(제보 196513, 덕질 기록 자리): 우리 크리에이터가 모델로 나온 실제 게시물을 그 게시물의 공개 썸네일과 함께 보여 준다.
 * 게시물은 인스타그램이라 새 창으로 열고(외부 링크 추적기가 UTM·클릭을 붙인다), '#광고' 게시물만 광고 노출·클릭을 센다. 항목이 없으면 구역을 그리지 않는다.
 */
export function GoodsShorts({ locale }: { locale: AppLocale }) {
  if (!SHOWCASE_SHORTS.length) return null;
  const title = pastEventsText(locale, "shorts");
  return <section className={styles.section} aria-label={title} data-goods-shorts>
    <FanSectionHeader title={title} />
    <ul className={styles.grid}>{SHOWCASE_SHORTS.map((short, index) => {
      const eventTitle = pastEventTitle(locale, short.eventKey);
      const title = short.eventKey === "elina-banksy" ? eventTitle : `${creatorName(short.creator.slug, locale)} · ${eventTitle}`;
      return <li key={short.key} data-row className={styles.item} style={enter(index)}>
        <FanSurface as="div" appearance="list" className={styles.card}>
          <Link className={styles.link} href={short.href as Route} target="_blank" rel="noopener noreferrer" data-showcase-short={short.key}
            data-outbound-placement="content" data-outbound-kind="social"
            {...(short.ad ? { "data-ad-banner": short.ad.id, "data-ad-advertiser": short.ad.advertiser, "data-ad-placement": "past_events_video" } : {})}>
            <span className={styles.reel}>
              <img src={short.image} alt="" width={640} height={800} loading="lazy" />
              {short.format !== "carousel" ? <span className={styles.play} aria-hidden="true"><FanIcon icon={Play} filled /></span> : null}
            </span>
            <span className={styles.panel}>
              <FanText as="strong" role="item" className={styles.name}>{title}</FanText>
              <span className={styles.meta}>
                <FanText as="span" role="meta">Instagram</FanText>
                {short.ad ? <FanTag tone="neutral" size="sm">{pastEventsText(locale, "ad")}</FanTag> : null}
              </span>
            </span>
          </Link>
        </FanSurface>
      </li>;
    })}</ul>
  </section>;
}

/**
 * 굿즈 탭 '협찬 브랜드'(제보 196513): 공개 공지·광고 게시물에 이름이 나온 브랜드를 로고와 함께 한 줄로 소개한다.
 * 이 자리는 나중에 기프티콘 교환·커머스로 이어질 수 있다(이번에는 소개와 이동만). 항목이 없으면 구역을 그리지 않는다.
 */
export function SponsorBrands({ locale }: { locale: AppLocale }) {
  if (!SPONSOR_BRANDS.length) return null;
  const title = pastEventsText(locale, "brands");
  return <section className={styles.section} aria-label={title} data-sponsor-brands>
    <FanSectionHeader title={title} />
    <ul className={styles.grid}>{SPONSOR_BRANDS.map((brand, index) => {
      const external = /^https:\/\//.test(brand.href);
      const body = <>
        <span className={styles.logo}><img src={brand.logo} alt="" width={320} height={200} loading="lazy" /></span>
        <span className={styles.panel}>
          <FanText as="strong" role="item" className={styles.name}>{brand.name}</FanText>
          <FanText as="span" role="meta">{brand.role === "advertiser" ? sponsorBrandLine(locale, brand.key) : sponsorBrandRole(locale, brand.role, creatorName(brand.creator.slug, locale))}</FanText>
        </span>
      </>;
      return <li key={brand.key} data-row className={styles.item} style={enter(index)}>
        <FanSurface as="div" appearance="list" className={styles.card}>
          {external
            ? <Link className={styles.link} href={brand.href as Route} target="_blank" rel="noopener noreferrer" data-sponsor-brand={brand.key} data-outbound-placement="content" data-outbound-kind="website">{body}</Link>
            : <Link className={styles.link} href={`${brand.href}?locale=${locale}` as Route} data-sponsor-brand={brand.key}>{body}</Link>}
        </FanSurface>
      </li>;
    })}</ul>
  </section>;
}
