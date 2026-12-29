import type { LiveCalendarEvent, LiveCalendarMonth } from "@/features/live/domain/live-calendar";
import { liveStatusAt } from "@/features/live/domain/live-time-display";
import type { Schedule } from "./participation";
import { allDayDates } from "./schedule-time";
export type CalendarEntry = LiveCalendarEvent & { artistSlug?: string; schedule?: Schedule; allDay?: readonly string[] };
type Artist = { slug: string; name: string; image: string };
export function combinedCalendarDays(calendar: LiveCalendarMonth, schedules: readonly Schedule[], artists: readonly Artist[], liveArtists: ReadonlyMap<string, string>, now = Date.now()) {
  const byDate = new Map<string, CalendarEntry[]>();
  for (const schedule of schedules) {
    const allDay = allDayDates(schedule.startsAt, schedule.endsAt, schedule.timeZone);
    const dates = allDay ?? [new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(schedule.startsAt))];
    const artist = artists.find(item => item.slug === schedule.celebritySlug);
    const entry: CalendarEntry = { id: schedule.id, slug: `schedule-${schedule.id}`, startsAt: schedule.startsAt,
      effectiveStatus: schedule.status === "cancelled" ? "cancelled" : Date.parse(schedule.endsAt) <= now ? "ended" : "scheduled",
      title: schedule.title, celebrity: { name: schedule.celebrityName, image: artist?.image ?? "/images/avatars/star-pink.webp" },
      reservationState: null, hasBenefit: false, artistSlug: schedule.celebritySlug, schedule, ...(allDay ? { allDay } : {}) };
    for (const date of dates) byDate.set(date, [...(byDate.get(date) ?? []), entry]);
  }
  return calendar.days.map(day => ({ ...day, events: [
    ...day.events.map((event): CalendarEntry => ({ ...event, effectiveStatus: liveStatusAt(event, now), artistSlug: liveArtists.get(event.slug) ?? event.celebrity.slug })), ...(byDate.get(day.date) ?? []),
  ].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id)) }));
}
