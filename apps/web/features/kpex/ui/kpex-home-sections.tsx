import Image from "next/image";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { fanActionClassName } from "@/components/fan-ui/fan-action";
import { BusinessInquiryProvider, InquiryButton } from "@/components/us-fanmeetings/inquiry-dialog";
import type { AppLocale } from "@/i18n/locales";
import { kpexCopy, kpexImages, kpexLocale } from "../copy";
import styles from "./kpex-home-sections.module.css";

/** Figma 28:898 (390) · 28:383 (1440). The contact button opens the shared partner inquiry; nothing KPEX-specific is stored. */
export function KpexBanner({ locale }: { locale: AppLocale }) {
  const t = kpexCopy[kpexLocale(locale)].banner;
  return <BusinessInquiryProvider locale={locale} kind="partner">
    <section className={styles.banner} data-figma-node="28:898 28:383" aria-labelledby="kpex-banner-title">
      <Image className={styles.bannerImage} src={kpexImages.banner} alt="" fill priority sizes="(min-width: 1024px) 986px, 358px" />
      <div className={styles.bannerBody}>
        {/* design-lint-allow C2 until=2027-06-15: 배너 제목은 시안 28:898·28:383 의 26/32 글자라 FanHeading 의 크기 표에 없다 */}
        <h2 id="kpex-banner-title" className={styles.bannerTitle}>{t.title}</h2>
        <FanText as="p" role="body" className={styles.bannerDate}>{t.date}</FanText>
        <InquiryButton className={fanActionClassName("primary", { className: styles.bannerAction })}>{t.contact}</InquiryButton>
      </div>
    </section>
  </BusinessInquiryProvider>;
}

/** Figma 28:914 (390) · 28:401 (1440). */
export function KpexBrands({ locale }: { locale: AppLocale }) {
  const copy = kpexCopy[kpexLocale(locale)];
  return <section className={styles.brands} data-figma-node="28:914 28:401" aria-labelledby="kpex-brands-title">
    <div className={styles.sectionHead}>
      <FanHeading id="kpex-brands-title">{copy.brands.title}</FanHeading>
      <FanTag tone="fan">{copy.brands.open}</FanTag>
    </div>
    <ul className={styles.offers}>
      {copy.offers.map((offer) => <li key={offer.key} data-row="">
        <FanSurface as="div" appearance="list" className={styles.offer}>
        <div className={styles.offerPhoto}>
          <Image src={offer.key === "broadcast" ? kpexImages.broadcast : kpexImages.booth} alt={offer.alt} fill sizes="(min-width: 1024px) 483px, 175px" />
        </div>
        <div className={styles.offerBody}>
          <FanText as="h3" role="item">{offer.title}</FanText>
          {offer.lines.map((line) => <FanText as="p" role="meta" key={line}>{line}</FanText>)}
        </div>
        </FanSurface>
      </li>)}
    </ul>
  </section>;
}

/** Figma 28:949 (390) · 28:438 (1440). The tiles scroll sideways at 390 and share the row at 1440. */
export function KpexCategories({ locale }: { locale: AppLocale }) {
  const t = kpexCopy[kpexLocale(locale)].categories;
  return <section className={styles.categories} data-figma-node="28:949 28:438" aria-labelledby="kpex-categories-title">
    <div className={styles.sectionHead}><FanHeading id="kpex-categories-title">{t.title}</FanHeading></div>
    <FanScrollRow className={styles.tiles} locale={locale} label={t.title}>
      {t.items.map((label, index) => <li key={label} className={styles.tile} data-row="">
        <Image src={kpexImages.categories[index]!} alt="" fill sizes="(min-width: 1024px) 120px, 81px" />
        <FanText role="label" className={styles.tileLabel}>{label}</FanText>
      </li>)}
    </FanScrollRow>
  </section>;
}
