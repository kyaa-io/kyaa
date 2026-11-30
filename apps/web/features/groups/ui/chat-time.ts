import type { AppLocale } from "@/i18n/locales";

type Message = { createdAt: string; profileId: string; id?: string };

function calendarDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

export function chatTimes(items: Message[], locale: AppLocale, now = new Date(), divider?: string | null) {
  const clock = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
  const dated = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });
  const heading = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", weekday: "long" });
  const withYear = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", day: "numeric", weekday: "long" });
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const dates = items.map(item => new Date(item.createdAt));
  const today = calendarDay(now);
  return dates.map((date, index) => {
    if (!Number.isFinite(date.getTime())) return { heading: null, label: null, dayLabel: "", grouped: false };
    const day = calendarDay(date);
    const previous = dates[index - 1], next = dates[index + 1];
    const elapsed = previous ? date.getTime() - previous.getTime() : Infinity;
    const grouped = Boolean(previous && calendarDay(previous) === day && items[index]?.profileId === items[index - 1]?.profileId && (!divider || items[index]?.id !== divider) && elapsed >= 0 && elapsed < 300_000);
    const dayLabel = day === today || day === today - 1 ? relative.format(day - today, "day") : (date.getFullYear() === now.getFullYear() ? heading : withYear).format(date);
    const gap = next ? next.getTime() - date.getTime() : Infinity;
    const continues = next && items[index]?.profileId === items[index + 1]?.profileId
      && (!divider || items[index + 1]?.id !== divider) && calendarDay(next) === day && gap >= 0 && gap < 60_000;
    return {
      grouped, dayLabel,
      heading: !previous || calendarDay(previous) !== day ? dayLabel : null,
      label: continues ? null : (today - day > 7 ? dated : clock).format(date),
    };
  });
}
