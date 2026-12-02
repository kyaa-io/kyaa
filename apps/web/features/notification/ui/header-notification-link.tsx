"use client";
import { useRef, useState } from "react";
import { Bell } from "lucide-react";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { useOwnedFanResource } from "@/components/fan-ui/use-owned-fan-resource";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { mySummaryPath, mySummarySchema } from "@/features/my/domain/my-summary";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { translate } from "@/i18n/messages";
import { messages } from "@/i18n/catalogs/features__notification__ui__header-notification-link";
import { NotificationPanel } from "./notification-panel";
import styles from "./header-notification-link.module.css";

const parseSummary = (body: unknown) => mySummarySchema.parse((body as { summary?: unknown } | null)?.summary);

/** Shown on the badge and in the accessible name: 1–99 as is, more as 99+. The summary counts only up to 100, so above 99 is not an exact number. */
export function unreadBadgeText(count: number) { return count > 99 ? "99+" : String(count); }

export function unreadLabel(locale: AppLocale, label: string, count: number) {
  if (count <= 0) return label;
  const n = count > 99 ? unreadBadgeText(count) : count.toLocaleString(locale);
  return `${label}, ${locale === "ko" ? `안 읽은 알림 ${n}개` : translate(locale, messages.headerUnreadNotifications, "{0} unread", [n])}`;
}

/** Header bell (E6): the unread count from the one shared summary read (`unreadNotificationCount`, one row per notification, so a bundle of
 * artist comments counts once). The header already reads the same summary for the favorite, so this adds no request. Signed out or while
 * loading: the plain bell. The bell keeps the 4차 place and number badge and opens the inbox panel (6차 E) — a popover under the bell
 * from 1024, a full sheet below. */
export function useHeaderUnreadCount(locale: AppLocale) {
  const auth = useByUsAuth();
  const summary = useOwnedFanResource(auth.authenticated ? mySummaryPath(toContentLocale(locale)) : null, parseSummary, auth);
  return summary.state.status === "ready" ? summary.state.data.unreadNotificationCount : 0;
}

export function HeaderNotificationLink({ locale, label, className }: { locale: AppLocale; label: string; className?: string }) {
  const count = useHeaderUnreadCount(locale);
  const name = unreadLabel(locale, label, count);
  // One ref for the life of the bell: the panel measures from it and returns focus to it.
  const bellRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <FanIconButton ref={bellRef} className={`${className ?? ""} ${styles.link}`} aria-label={name} title={name} data-unread={count}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <Bell aria-hidden="true" />
      {count > 0 ? <span className={styles.badge} aria-hidden="true">{unreadBadgeText(count)}</span> : null}
    </FanIconButton>
    <NotificationPanel open={open} onOpenChange={setOpen} locale={locale} anchorRef={bellRef} />
  </>;
}
