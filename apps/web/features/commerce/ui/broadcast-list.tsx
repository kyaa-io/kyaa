"use client";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import type { CommerceBroadcast } from "../domain/commerce";
import { commerceCopy, platformName } from "./commerce-copy";
import styles from "./commerce.module.css";

export function broadcastTime(value: string, locale: AppLocale) {
  return new Intl.DateTimeFormat(locale, { calendar: "gregory", timeZone: "Asia/Seoul", month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

/** Broadcast rows: each one opens the platform's own page. */
export function BroadcastList({ items, locale, now = Date.now() }: { items: CommerceBroadcast[]; locale: AppLocale; now?: number }) {
  const t = commerceCopy(locale);
  return <FanSurface as="div" appearance="list"><ul>{items.map(item => {
    const onAir = Date.parse(item.startsAt) <= now && Date.parse(item.endsAt) > now;
    // The brand's own logo is shipped with the app; a platform's cover is on its server and may stop loading.
    const picture = item.brandLogoUrl ?? item.thumbnailUrl;
    return <li key={item.id} data-row className={styles.broadcast}><a href={item.url} target="_blank" rel="noopener noreferrer" data-outbound-kind="external">
      {picture ? <img className={styles.broadcastImage} data-logo={Boolean(item.brandLogoUrl) || undefined} src={picture} alt="" width={56} height={42} loading="lazy" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} /> : null}
      <span className={styles.broadcastText}>
        <FanText role="row-title" className={styles.clamp}>{item.title}</FanText>
        <FanText role="meta" className={styles.broadcastMeta}>
          {onAir ? <FanTag tone="fan" size="sm">{t.onAir}</FanTag> : null}
          <time dateTime={item.startsAt} suppressHydrationWarning>{broadcastTime(item.startsAt, locale)}</time>
          {" · "}<span>{[platformName(item.platform, locale), item.brandName].filter(Boolean).join(" · ")}</span>
        </FanText>
      </span>
      <span className={styles.srOnly}>{t.newWindow}</span>
    </a></li>;
  })}</ul></FanSurface>;
}
