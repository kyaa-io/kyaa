"use client";
import { TranslatedText } from "@/features/content-safety/ui/use-automatic-translation";
import { useScheduleMonth } from "@/features/schedules/ui/use-schedule-month";
import { combinedCalendarDays, type CalendarEntry } from "@/features/schedules/domain/calendar-entries";
import { GroupImage } from "@/features/groups/ui/group-image";
import { ParticipationState } from "@/features/schedules/ui/participation-ui";
import { participationCopy } from "@/i18n/catalogs/features__schedules__ui__participation";

import { toContentLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/features__live__ui__live-calendar-screen";
import { additionalLocales, translate, mongolianOrEnglish } from "@/i18n/messages";
import type { PhotoSet } from "@/features/media/domain/public-image";
import { CalendarArt } from "@/components/fan-calendar/calendar-art";
import { CalendarMonthArt, CalendarPhotoStack } from "@/components/fan-calendar/calendar-header-art";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { Dialog } from "@/components/ui/overlay/accessible-overlay";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { CreatorImage } from "@/components/fan-ui/creator-image";

import { LiveStatusIndicator } from "@/components/live-status-indicator";

import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { untypedRouter } from "@/lib/navigation/untyped";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";

import { FanAppFrame, FanContentContainer, type FanLocale } from "@/components/fan-shell/fan-app-shell";
import { CalendarDayNumber, CalendarMonthHeader } from "../../../components/fan-calendar/calendar-parts";
import { isCalendarMonthLinked, liveCalendarMonthSchema, type LiveCalendarMonth } from "../domain/live-calendar";
import type { ExternalLiveProvider } from "../domain/live-event";
import { liveTimeLabel, type LiveStartEvent } from "../domain/live-time-display";
import { LiveReservationLegend, LiveReservationMark } from "./live-reservation-mark";
import { LiveTimeIndicator } from "./live-time-indicator";
import { FanHeading } from "../../../components/fan-ui/fan-heading";
import { FanSectionLink } from "../../../components/fan-ui/fan-section-link";
import styles from "./live-calendar-screen.module.css";
import { allDayRange } from "@/features/schedules/domain/schedule-time";

function fitLowResolution(image: HTMLImageElement, target: HTMLElement = image) {
  const small = image.naturalWidth > 0 && image.naturalWidth < 72;
  target.style.width = small ? `${image.naturalWidth}px` : "";
  target.style.height = small ? `${image.naturalHeight}px` : "";
  image.style.objectFit = small ? "contain" : image.style.objectFit;
}
function fitCreatorFrame(image: HTMLImageElement) {
  const frame = image.closest<HTMLElement>("[data-creator-image-frame]");
  if (frame) fitLowResolution(image, frame);
}
function markLowResolution(event: SyntheticEvent<HTMLImageElement>) {
  fitLowResolution(event.currentTarget);
}
export type GroupCalendarEntry = {
  id: string; title: string; startsAt: string; effectiveStatus: "scheduled" | "ended" | "cancelled";
  reservationState: null; group: { name: string; imageUrl: string | null; detailHref: string };
};
type DisplayEntry = CalendarEntry | GroupCalendarEntry;

export type LiveCalendarCelebrityFilter = {
  slug: string;
  name: string;
  image: string;
  photos?: PhotoSet;
  imagePosition?: string;
};

export type LiveCalendarEventMetadata = {
  eventSlug: string;
  celebritySlug: string;
  platforms: readonly ExternalLiveProvider[];
};

const copy = {
  ko: {
    title: "LIVE 캘린더",
    previous: "이전 달",
    next: "다음 달",
    catalog: "전체 LIVE",
    weekdays: ["일", "월", "화", "수", "목", "금", "토"],
    status: { scheduled: "예정", live: "LIVE 중", ended: "종료", cancelled: "취소" },
    empty: "예정된 LIVE가 없어요.",
    filteredEmpty: "선택한 셀럽의 이번 달 LIVE가 없어요.",
    filterTitle: "셀럽 일정 필터",
    filterHelp: "여러 셀럽을 함께 선택할 수 있어요.",
    allCelebrities: "전체 셀럽 일정",
    allSelected: "전체 보기",
    selectedCount: (count: number) => `${count}명 선택`,
    selectedResult: (date: string, count: number) => `${date} · LIVE ${count}개`,
    selectedEmpty: "선택한 날짜에 예정된 LIVE가 없어요.",
    platformLabel: "송출 플랫폼",
  },
  get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
    title: localizedMessages.m486f168dcd98[translationLocale],
    previous: localizedMessages.m0a9323ee46c9[translationLocale],
    next: localizedMessages.m9b710f72e853[translationLocale],
    catalog: localizedMessages.mb1a4776d6ee2[translationLocale],
    weekdays: [localizedMessages.m685893a63fe6[translationLocale], localizedMessages.m3bd154b00927[translationLocale], localizedMessages.m542318d64eec[translationLocale], localizedMessages.mb418c318b813[translationLocale], localizedMessages.mf72661995d20[translationLocale], localizedMessages.mf94dddd16a20[translationLocale], localizedMessages.mc4ee8dfc230e[translationLocale]],
    status: { scheduled: localizedMessages.mee5317aa60dd[translationLocale], live: localizedMessages.m3770e22e167f[translationLocale], ended: localizedMessages.m0863e3fb862e[translationLocale], cancelled: localizedMessages.me6581b1a04d9[translationLocale] },
    empty: localizedMessages.m807eb1786841[translationLocale],
    filteredEmpty: localizedMessages.m1af07149fa49[translationLocale],
    filterTitle: localizedMessages.m11a4c16b4ecc[translationLocale],
    filterHelp: localizedMessages.mc1e73dcb2b5e[translationLocale],
    allCelebrities: localizedMessages.m52a11f9cd87b[translationLocale],
    allSelected: localizedMessages.m6b17a82c5078[translationLocale],
    selectedCount: (count: number) => translate(translationLocale, localizedMessages.me2cc4a258dab, "{0} selected", [count]),
    selectedResult: (date: string, count: number) => translate(translationLocale, localizedMessages.m8f061c653bf4, "{0} · {1} LIVE {2}", [date, count, count === 1 ? "event" : "events"]),
    selectedEmpty: localizedMessages.mae3506ec87af[translationLocale],
    platformLabel: localizedMessages.md3391d70828f[translationLocale],
  })); },
  en: {
    title: "LIVE calendar",
    previous: "Previous month",
    next: "Next month",
    catalog: "All LIVE",
    weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    status: { scheduled: "Scheduled", live: "LIVE now", ended: "Ended", cancelled: "Cancelled" },
    empty: "No LIVE events scheduled.",
    filteredEmpty: "No LIVE events are scheduled for the selected celebrities this month.",
    filterTitle: "Filter by celebrity",
    filterHelp: "Select multiple celebrities to view their schedules together.",
    allCelebrities: "All celebrities",
    allSelected: "Showing all",
    selectedCount: (count: number) => `${count} selected`,
    selectedResult: (date: string, count: number) => `${date} · ${count} LIVE ${count === 1 ? "event" : "events"}`,
    selectedEmpty: "No LIVE events are scheduled for the selected date.",
    platformLabel: "Broadcast platforms",
  },

  ...additionalLocales((translationLocale) => ({
    title: localizedMessages.m486f168dcd98[translationLocale],
    previous: localizedMessages.m0a9323ee46c9[translationLocale],
    next: localizedMessages.m9b710f72e853[translationLocale],
    catalog: localizedMessages.mb1a4776d6ee2[translationLocale],
    weekdays: [localizedMessages.m685893a63fe6[translationLocale], localizedMessages.m3bd154b00927[translationLocale], localizedMessages.m542318d64eec[translationLocale], localizedMessages.mb418c318b813[translationLocale], localizedMessages.mf72661995d20[translationLocale], localizedMessages.mf94dddd16a20[translationLocale], localizedMessages.mc4ee8dfc230e[translationLocale]],
    status: { scheduled: localizedMessages.mee5317aa60dd[translationLocale], live: localizedMessages.m3770e22e167f[translationLocale], ended: localizedMessages.m0863e3fb862e[translationLocale], cancelled: localizedMessages.me6581b1a04d9[translationLocale] },
    empty: localizedMessages.m807eb1786841[translationLocale],
    filteredEmpty: localizedMessages.m1af07149fa49[translationLocale],
    filterTitle: localizedMessages.m11a4c16b4ecc[translationLocale],
    filterHelp: localizedMessages.mc1e73dcb2b5e[translationLocale],
    allCelebrities: localizedMessages.m52a11f9cd87b[translationLocale],
    allSelected: localizedMessages.m6b17a82c5078[translationLocale],
    selectedCount: (count: number) => translate(translationLocale, localizedMessages.me2cc4a258dab, "{0} selected", [count]),
    selectedResult: (date: string, count: number) => translate(translationLocale, localizedMessages.m8f061c653bf4, "{0} · {1} LIVE {2}", [date, count, count === 1 ? "event" : "events"]),
    selectedEmpty: localizedMessages.mae3506ec87af[translationLocale],
    platformLabel: localizedMessages.md3391d70828f[translationLocale],
  }))
} as const;

const platformLabel: Record<ExternalLiveProvider, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  chzzk: "CHZZK",
};

const calendarTitlesKo = new Map([
  ["ifew-100-days-tiktok-20260912", "이퓨 틱톡100일 기념"],
  ["elina-banksy-instagram-20260918", "엘리나 Instagram LIVE"],
]);

function calendarHref(month: string, locale: FanLocale, celebritySlugs: readonly string[]) {
  const params = new URLSearchParams({ month, locale });
  for (const slug of celebritySlugs) params.append("celebrity", slug);
  return `/live/calendar?${params.toString()}` as Route;
}

const formatters = {
  ...additionalLocales((locale) => ({
    month: new Intl.DateTimeFormat(locale, { calendar: "gregory", year: "numeric", month: "long", timeZone: "Asia/Seoul" }),
    day: new Intl.DateTimeFormat(locale, { calendar: "gregory", year: "numeric", month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" }),
    time: new Intl.DateTimeFormat(locale, { calendar: "gregory", hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }),
  })),
  ko: {
    month: new Intl.DateTimeFormat("ko-KR", { calendar: "gregory", year: "numeric", month: "long", timeZone: "Asia/Seoul" }),
    day: new Intl.DateTimeFormat("ko-KR", { calendar: "gregory", year: "numeric", month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" }),
    time: new Intl.DateTimeFormat("ko-KR", { calendar: "gregory", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" }),
  },
  mn: {
    month: new Intl.DateTimeFormat("mn-MN", { calendar: "gregory", year: "numeric", month: "long", timeZone: "Asia/Seoul" }),
    day: new Intl.DateTimeFormat("mn-MN", { calendar: "gregory", year: "numeric", month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" }),
    time: new Intl.DateTimeFormat("mn-MN", { calendar: "gregory", hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }),
  },
  en: {
    month: new Intl.DateTimeFormat("en-US", { calendar: "gregory", year: "numeric", month: "long", timeZone: "Asia/Seoul" }),
    day: new Intl.DateTimeFormat("en-US", { calendar: "gregory", year: "numeric", month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" }),
    time: new Intl.DateTimeFormat("en-US", { calendar: "gregory", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Seoul" }),
  },
} as const;

function adjacentMonth(month: string, offset: -1 | 1) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year!, monthNumber! - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string, locale: FanLocale) {
  const [year, monthNumber] = month.split("-").map(Number);
  return formatters[locale].month.format(new Date(Date.UTC(year!, monthNumber! - 1, 15)));
}

function dayLabel(date: string, locale: FanLocale) {
  const [year, month, day] = date.split("-").map(Number);
  return formatters[locale].day.format(new Date(Date.UTC(year!, month! - 1, day!, 3)));
}

function eventTime(startsAt: string, locale: FanLocale) {
  return formatters[locale].time.format(new Date(startsAt));
}

function calendarWeekday(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return matches;
}

export function LiveCalendarScreen({
  initialCalendar,
  locale,
  celebrities,
  unlistedSlugs = [],
  eventMetadata,
  initialCelebritySlugs,
  embedded = false,
  initialSelectedDate,
  groupScope,
  groupEntries = [],
  refreshLive = true,
  compact = false,
  loading,
  onMonthChange,
}: {
  initialCalendar: LiveCalendarMonth;
  locale: FanLocale;
  celebrities: readonly LiveCalendarCelebrityFilter[];
  /** Left out of the filter chips unless already selected (a link may name one); their events still render. */
  unlistedSlugs?: readonly string[];
  eventMetadata: readonly LiveCalendarEventMetadata[];
  initialCelebritySlugs: readonly string[];
  embedded?: boolean;
  initialSelectedDate?: string;
  groupScope?: { celebritySlug?: string; calendarPath: string };
  groupEntries?: readonly GroupCalendarEntry[];
  refreshLive?: boolean;
  compact?: boolean;
  /** 일정을 아직 읽는 중이면 접근성 이름(글자로는 그리지 않는다). 달력은 바로 그리고 일정 자리만 비워 둔다(빈 달로 읽히지 않게 빈 문구를 숨긴다). */
  loading?: string;
  onMonthChange?: (month:string)=>void;
}) {
  const router = useRouter();
  const { ready, authenticated, getAccessToken } = usePrivy();
  const session = useByUsSession();
  const requestAuthenticated = ready && session.ready && authenticated;
  const [calendar, setCalendar] = useState(initialCalendar);
  const [openedAt] = useState(() => Date.now());
  const monthSchedules = useScheduleMonth(initialCalendar.month, locale, groupScope?.celebritySlug, !groupScope || Boolean(groupScope.celebritySlug));
  // The cross-creator lists leave unlisted creators out; one a link opened this calendar for is read by its own slug.
  const linkedUnlisted = groupScope ? [] : initialCelebritySlugs.filter((slug) => unlistedSlugs.includes(slug)).slice(0, 10);
  const linkedSchedules = useScheduleMonth(initialCalendar.month, locale, linkedUnlisted, linkedUnlisted.length > 0);
  // A string, so the refresh callback stays stable across renders.
  const linkedQuery = groupScope ? "" : initialCelebritySlugs.filter((slug) => unlistedSlugs.includes(slug)).slice(0, 10).map((slug) => `&celebrity=${encodeURIComponent(slug)}`).join("");
  const linkedKey = linkedUnlisted.join(",");
  // The month list owns the loading, error and retry state; a failed linked read only leaves those creators' schedules out.
  const schedules = linkedKey === "" ? monthSchedules : {
    ...monthSchedules,
    items: [...monthSchedules.items, ...linkedSchedules.items.filter((item) => !monthSchedules.items.some((own) => own.id === item.id))],
  };
  const participation = participationCopy(locale);
  const [selectedCelebritySlugs, setSelectedCelebritySlugs] = useState<string[]>([
    ...initialCelebritySlugs,
  ]);
  const [eventPositions, setEventPositions] = useState<Record<string, number>>({});
  const [modalDate, setModalDate] = useState<string | null>(null);
  const gesture = useRef<{ date: string; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const refreshedStarts = useRef(new Set<string>());
  const refreshController = useRef<AbortController | null>(null);
  const mobileResultHeading = useRef<HTMLHeadingElement | null>(null);
  const pendingMobileSelection = useRef<{ date: string; focus: boolean } | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(initialSelectedDate ?? null);
  const isMobileViewport = useMediaQuery("(max-width: 63.99rem)");
  const isMobileCalendar = compact || isMobileViewport;
  const activeDate = selectedDate?.startsWith(`${calendar.month}-`) ? selectedDate : null;
  const t = { ...copy[locale], title: participation.schedules, empty: participation.empty, filteredEmpty: participation.empty, selectedEmpty: participation.empty, selectedResult: (date: string, count: number) => `${date} · ${participation.schedules} ${count}` };
  const today = new Intl.DateTimeFormat("en-CA", { calendar: "gregory", timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const previous = adjacentMonth(calendar.month, -1);
  const next = adjacentMonth(calendar.month, 1);
  const firstWeekday = calendarWeekday(
    calendar.days[0]?.date ?? `${calendar.month}-01`,
  );
  const trailingCellCount = (7 - ((firstWeekday + calendar.days.length) % 7)) % 7;
  const metadataByEventSlug = useMemo(
    () => new Map(eventMetadata.map((metadata) => [metadata.eventSlug, metadata])),
    [eventMetadata],
  );
  const selectedCelebritySet = useMemo(
    () => new Set(groupScope ? groupScope.celebritySlug ? [groupScope.celebritySlug] : [] : selectedCelebritySlugs),
    [selectedCelebritySlugs, groupScope],
  );
  const visibleDays = useMemo(() => combinedCalendarDays(calendar, schedules.items, celebrities,
    new Map(eventMetadata.map(item => [item.eventSlug, item.celebritySlug]))).map(day => ({
      ...day, events: [...(selectedCelebritySet.size === 0 ? day.events : day.events.filter(event => event.artistSlug !== undefined && selectedCelebritySet.has(event.artistSlug))),
        ...groupEntries.filter(event => new Date(Date.parse(event.startsAt) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10) === day.date),
      ].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id)) as DisplayEntry[],
    })), [calendar, schedules.items, celebrities, eventMetadata, selectedCelebritySet, groupEntries]);
  useEffect(() => {
    document.getElementById("live-calendar-main")?.querySelectorAll<HTMLImageElement>("[data-creator-image-frame] img").forEach((image) => { if (image.complete) fitCreatorFrame(image); });
  }, [visibleDays, modalDate]);
  // A multi-day event sits on each of its dates but counts once.
  const visibleEventCount = new Set(visibleDays.flatMap(day => day.events.map(event => event.id))).size;
  const activeDay = activeDate ? visibleDays.find((day) => day.date === activeDate) : undefined;
  const activeEventCount = activeDay?.events.length ?? 0;

  useEffect(() => {
    setCalendar(initialCalendar);
    setEventPositions({});
    setModalDate(null);
  }, [initialCalendar]);

  useEffect(() => {
    setSelectedCelebritySlugs([...initialCelebritySlugs]);
    setEventPositions({});
    setModalDate(null);
  }, [initialCelebritySlugs]);

  useEffect(() => {
    const pending = pendingMobileSelection.current;
    if (!activeDate || pending?.date !== activeDate) return;
    pendingMobileSelection.current = null;
    const frame = window.requestAnimationFrame(() => {
      const heading = mobileResultHeading.current;
      if (!heading) return;
      heading.scrollIntoView?.({
        block: "start",
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
      if (pending.focus) heading.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeDate]);

  const abortCalendarRefresh = useCallback(() => {
    refreshController.current?.abort();
    refreshController.current = null;
  }, []);

  const refreshCalendar = useCallback(async () => {
    if (!ready || !refreshLive || (groupScope && !groupScope.celebritySlug)) return;
    abortCalendarRefresh();
    const controller = new AbortController();
    refreshController.current = controller;
    try {
      const token = requestAuthenticated ? await getAccessToken() : null;
      if (controller.signal.aborted) return;
      if (requestAuthenticated && !token) return;
      const response = await fetch(
        `/api/live-events/calendar?month=${initialCalendar.month}&locale=${toContentLocale(locale)}${groupScope ? "&identity=1" : linkedQuery}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          signal: controller.signal,
        },
      );
      if (!response.ok) return;
      const nextCalendar = liveCalendarMonthSchema.parse(await response.json());
      if (controller.signal.aborted) return;
      setCalendar(nextCalendar);
    } catch {
      // Keep the current calendar visible if identity restoration or refresh fails.
    } finally {
      if (refreshController.current === controller) refreshController.current = null;
    }
  // Session generation deliberately restarts and aborts an otherwise identical public refresh.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abortCalendarRefresh, getAccessToken, initialCalendar.month, locale, ready, requestAuthenticated, session.generation, groupScope, refreshLive, linkedQuery]);

  useEffect(() => {
    if (!ready) return;
    if ((!requestAuthenticated && !session.pending) && !groupScope?.celebritySlug) {
      abortCalendarRefresh();
      setCalendar(initialCalendar);
      return;
    }
    void refreshCalendar();
    return abortCalendarRefresh;
  }, [abortCalendarRefresh, initialCalendar, ready, refreshCalendar, requestAuthenticated, session.pending, groupScope?.celebritySlug]);

  const handleStartReached = useCallback((event: LiveStartEvent) => {
    const key = `${event.id ?? "event"}:${event.startsAt}`;
    if (refreshedStarts.current.has(key)) return;
    refreshedStarts.current.add(key);
    void refreshCalendar();
  }, [refreshCalendar]);

  function selectCelebrities(next: readonly string[]) {
    const ordered = celebrities
      .map((celebrity) => celebrity.slug)
      .filter((slug) => next.includes(slug));
    setSelectedCelebritySlugs(ordered);
    setSelectedDate(null);
    setEventPositions({});
    setModalDate(null);
    const href = calendarHref(calendar.month, locale, ordered);
    window.history.replaceState(window.history.state, "", href);
  }

  function toggleCelebrity(slug: string) {
    selectCelebrities(selectedCelebritySet.has(slug)
      ? selectedCelebritySlugs.filter((selected) => selected !== slug)
      : [...selectedCelebritySlugs, slug]);
  }

  function selectMobileDate(date: string, focusResult: boolean) {
    const nextDate = activeDate === date ? null : date;
    pendingMobileSelection.current = nextDate ? { date: nextDate, focus: focusResult } : null;
    setSelectedDate(nextDate);
  }

  const modalDay = visibleDays.find(day => day.date === modalDate);
  const hasVisibleReservation = visibleDays.some((day) => day.events.some((event) => event.reservationState === "reserved"));
  function renderEvent(
    event: DisplayEntry,
    { isCurrent = true, showRelativeTime = false }: { isCurrent?: boolean; showRelativeTime?: boolean } = {},
  ) {
    if ("group" in event) return <article className={styles.event} key={`group-${event.id}`} aria-label={event.title} data-current={isCurrent ? "true" : "false"} data-calendar-event-status={event.effectiveStatus}>
      <Link className={styles.eventLink} href={event.group.detailHref as Route} aria-label={locale === "ko" ? `${event.title} 상세 보기` : translate(locale, localizedMessages.m207f5e914afc, "View {0} details", [event.title])}>
        {event.group.imageUrl && <GroupImage locale={locale} className={styles.eventPortrait} src={event.group.imageUrl} alt="" width={72} height={96} style={{objectFit:"cover"}} onLoad={markLowResolution}/>}
        <span className={styles.eventMeta}><time dateTime={event.startsAt}>{eventTime(event.startsAt, locale)}</time></span>
        <strong className={styles.eventTitle}><TranslatedText text={event.title} locale={locale} controls={false}/></strong>
        <span className={styles.eventTopline}><span className={styles.creator}>{event.group.name}</span><span className={styles.status}>{t.status[event.effectiveStatus]}</span></span>
      </Link>
    </article>;
    const title = locale === "ko" ? calendarTitlesKo.get(event.slug) ?? event.title : event.title;
    const metadata = metadataByEventSlug.get(event.slug);
    const creatorSlug = event.artistSlug ?? metadata?.celebritySlug ?? "";
    const creatorPhotos = celebrities.find((creator) => creator.slug === creatorSlug);
    const platforms = metadata?.platforms ?? [];
    const platformNames = platforms.map((platform) => platformLabel[platform]);
    const tone = [...event.slug].reduce((sum, character) => sum + character.charCodeAt(0), 0) % 4;
    return <article onLoadCapture={(loaded: SyntheticEvent<HTMLElement>) => { if (loaded.target instanceof HTMLImageElement) fitCreatorFrame(loaded.target); }} className={styles.event} key={event.id} aria-label={title} data-current={isCurrent ? "true" : "false"} data-calendar-event-status={event.effectiveStatus} data-calendar-event-tone={tone}>
      <Link
        className={styles.eventLink}
        href={`${event.schedule?.detailHref ?? `/live/${event.slug}`}?locale=${locale}` as Route}
        aria-label={locale === "ko" ? `${title} 상세 보기` : translate(locale, localizedMessages.m207f5e914afc, "View {0} details", [title])}
      >
        <CreatorImage className={styles.eventPortrait} slug={creatorSlug} src={event.celebrity.image} photos={creatorPhotos?.photos ?? event.celebrity.photos} position={creatorPhotos?.imagePosition ?? event.celebrity.imagePosition} alt="" width={72} height={96} sizes="72px" presentation="vertical" framed />
        <span className={styles.eventMeta}>
          {event.allDay ? <time dateTime={event.allDay[0]}>{allDayRange(event.allDay, locale)}</time> : <time dateTime={event.startsAt}>{eventTime(event.startsAt, locale)}</time>}
        </span>
        <strong className={styles.eventTitle}><TranslatedText text={title} locale={locale} controls={false} />{event.reservationState === "reserved" ? <LiveReservationMark locale={locale} className={styles.reservationMark} /> : null}</strong>
        <span className={styles.eventTopline}>
          <CreatorAvatar slug={creatorSlug} src={event.celebrity.image} photos={creatorPhotos?.photos ?? event.celebrity.photos} position={creatorPhotos?.imagePosition ?? event.celebrity.imagePosition} size={24} />
          <span className={styles.creator}>{event.celebrity.name}</span>
          {platforms.length > 0 ? <span
            className={styles.platforms}
            aria-label={`${t.platformLabel}: ${platformNames.join(", ")}`}
          >
            {platforms.map((platform) => <Image
              src={`/images/guest-home/${platform}.${platform === "chzzk" ? "png" : "svg"}`}
              alt=""
              width={14}
              height={14}
              key={platform}
            />)}
          </span> : null}
          {event.schedule ? <span className={styles.status}>{event.schedule.status === "cancelled" ? participation.cancelled : participation[event.schedule.kind]}</span> : showRelativeTime
            ? <LiveTimeIndicator event={event} locale={locale} active onStartReached={handleStartReached} variant="text" className={styles.calendarTimeIndicator} />
            : event.effectiveStatus === "live" || event.effectiveStatus === "scheduled" ? <LiveStatusIndicator className={styles.calendarStatus} label={event.effectiveStatus === "scheduled" && Date.parse(event.startsAt) <= openedAt ? liveTimeLabel(event, openedAt, locale) : t.status[event.effectiveStatus]} status={event.effectiveStatus} locale={locale} density="compact" /> : <span className={styles.status} data-status={event.effectiveStatus}>{t.status[event.effectiveStatus]}</span>}
        </span>
        {event.hasBenefit === true ? <span className={styles.eventExtras}>
          {event.hasBenefit === true ? <span className={styles.benefit}>Benefit</span> : null}
        </span> : null}
      </Link>
    </article>;
  }

  const monthHref = (month: string) => {
    if (!groupScope) return calendarHref(month, locale, selectedCelebritySlugs);
    const [pathname, search = ""] = groupScope.calendarPath.split("?");
    const query = new URLSearchParams(search); query.set("month", month); query.set("locale", locale);
    return `${pathname}?${query}` as Route;
  };
  // An empty month far from today has no month address in the HTML (nothing for crawlers to chain through), yet people can always go on: the button opens it.
  const monthControl = (target: string, label: string) => compact && onMonthChange ? { onClick: () => onMonthChange(target), label }
    : isCalendarMonthLinked({ target, shown: calendar.month, today: today.slice(0, 7), shownHasEvents: visibleEventCount > 0 }) ? { href: monthHref(target), label }
    : { onClick: () => untypedRouter(router).push(monthHref(target)), label };
  const previousControl = monthControl(previous, `${t.previous}: ${monthLabel(previous, locale)}`);
  const nextControl = monthControl(next, `${t.next}: ${monthLabel(next, locale)}`);
  const catalogLink = <FanSectionLink className={styles.catalogLink} href={`/live?locale=${locale}`}>{t.catalog}</FanSectionLink>;
  const content = (
    <>
      <FanContentContainer as={embedded ? "section" : "main"} className={`${styles.main} ${embedded ? styles.embedded : ""} ${compact ? styles.compact : ""}`} id="live-calendar-main" tabIndex={-1}>
        {(!groupScope || groupScope.celebritySlug) && schedules.status === "error" && <ParticipationState locale={locale} status="error" retry={schedules.retry} />}
        {compact ? <div className={styles.editorialHeader}>
          <CalendarArt compact month={calendar.month} celebrity={groupScope || selectedCelebritySlugs.length === 1
          ? celebrities.find((celebrity) => celebrity.slug === (groupScope?.celebritySlug ?? selectedCelebritySlugs[0]))
          : undefined} />
        </div> : <div className={styles.calHead} data-calendar-head>
          <CalendarMonthHeader month={calendar.month} label={monthLabel(calendar.month, locale)} headingId="calendar-month-heading" art={<CalendarMonthArt month={calendar.month} />} previous={previousControl} next={nextControl} />
          <div className={styles.calHeadPhotos}><CalendarPhotoStack celebrity={groupScope || selectedCelebritySlugs.length === 1
          ? celebrities.find((celebrity) => celebrity.slug === (groupScope?.celebritySlug ?? selectedCelebritySlugs[0]))
          : undefined} /></div>
        </div>}

        {!groupScope && <section className={styles.filters} aria-labelledby="calendar-filter-heading">
          <div className={styles.filterHeading}>
            <div>
              <h2 id="calendar-filter-heading">{t.filterTitle}</h2>
              <p>{t.filterHelp}</p>
            </div>
          </div>
          <div className={styles.filterScroller} role="group" aria-label={t.filterTitle}>
            <button
              className={styles.filterChip}
              data-selected={selectedCelebritySlugs.length === 0 ? "true" : undefined}
              type="button"
              aria-pressed={selectedCelebritySlugs.length === 0}
              onClick={() => selectCelebrities([])}
            >
              {selectedCelebritySlugs.length === 0 ? <Check aria-hidden="true" /> : null}{t.allCelebrities}
            </button>
            {celebrities.filter((celebrity) => !unlistedSlugs.includes(celebrity.slug) || selectedCelebritySet.has(celebrity.slug)).map((celebrity) => {
              const selected = selectedCelebritySet.has(celebrity.slug);
              return <button
                className={styles.filterChip}
                data-selected={selected ? "true" : undefined}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleCelebrity(celebrity.slug)}
                key={celebrity.slug}
              >
                <CreatorAvatar slug={celebrity.slug} src={celebrity.image} photos={celebrity.photos} position={celebrity.imagePosition} size={24} />
                {celebrity.name}{selectedCelebritySet.has(celebrity.slug) ? <Check aria-hidden="true" /> : null}
              </button>;
            })}
          </div>
          <span className={styles.filterCount} aria-live="polite">
            {selectedCelebritySlugs.length > 0
              ? t.selectedCount(selectedCelebritySlugs.length)
              : t.allSelected}
          </span>
        </section>}

        <section className={styles.calendar} aria-labelledby="calendar-month-heading" aria-busy={loading ? true : undefined}>
          {loading && <span className={styles.srOnly} role="status" aria-busy="true">{loading}</span>}
          {compact && <CalendarMonthHeader
            month={calendar.month} label={monthLabel(calendar.month, locale)} headingId="calendar-month-heading"
            previous={previousControl} next={nextControl}
          />}
          {!compact && <div className={styles.listHead}>
            <FanHeading as={embedded ? "h2" : "h1"}>{t.title}</FanHeading>
            {loading ? <FanSkeleton width={24} height={20} className={styles.listCount} /> : null}
            {catalogLink}
          </div>}

          <div className={styles.mobileCalendar} data-mobile-calendar>
            <div className={styles.mobileWeekdays} aria-hidden="true">
              {t.weekdays.map((weekday) => <span key={weekday}>{weekday}</span>)}
            </div>
            <div className={styles.mobileMonth} role="group" aria-label={monthLabel(calendar.month, locale)}>
              {Array.from({ length: firstWeekday }, (_, index) => <span aria-hidden="true" key={`mobile-leading-${index}`} />)}
              {visibleDays.map((day) => <button
                type="button"
                className={styles.mobileDay}
                key={day.date}
                data-calendar-date={day.date}
                data-upcoming-day={day.events.some((event) => event.effectiveStatus === "scheduled" || event.effectiveStatus === "live") ? "true" : undefined}
                aria-label={`${dayLabel(day.date, locale)}, ${participation.schedules} ${day.events.length}`}
                aria-pressed={activeDate === day.date}
                aria-controls="calendar-day-list"
                onClick={(event) => selectMobileDate(day.date, event.detail === 0)}
              >
                <CalendarDayNumber date={day.date} today={today} />
                <span className={styles.mobileDayEvents} aria-hidden="true">
                  {Array.from({ length: Math.min(3, day.events.length) }, (_, index) => <i key={index} />)}
                </span>
              </button>)}
            </div>
            <div className={styles.mobileSelection}>
              <h3
                className={styles.mobileResultHeading}
                id="calendar-results-heading"
                ref={mobileResultHeading}
                tabIndex={-1}
                aria-live="polite"
                aria-atomic="true"
              >
                {activeDate
                  ? t.selectedResult(dayLabel(activeDate, locale), activeEventCount)
                  : loading ? participation.schedules : `${participation.schedules} ${visibleEventCount}`}
              </h3>
              <span className={styles.selectionActions}>
                {activeDate ? <button type="button" onClick={() => setSelectedDate(null)}>{t.allSelected}</button> : null}
                {!compact && catalogLink}
              </span>
            </div>
            {!loading && activeDate && activeEventCount === 0
              ? <p className={styles.calendarEmpty}>{t.selectedEmpty}</p> : null}
          </div>


          {compact && activeDay && activeDay.events.length > 0 && <div className={styles.compactEvents}>{activeDay.events.map(event=>renderEvent(event,{showRelativeTime:true}))}</div>}
          <div className={styles.weekdays} aria-hidden="true">
            {t.weekdays.map((weekday) => <span key={weekday}>{weekday}</span>)}
          </div>

          <div className={styles.days} id="calendar-day-list"
            data-mobile-empty={!loading && !visibleDays.some((day) => day.events.length > 0 && (!activeDate || day.date === activeDate)) ? "true" : undefined}
            data-mobile-selected={activeDate ? "true" : undefined}
            data-month-empty={visibleEventCount === 0 ? "true" : undefined}
          >
            {Array.from({ length: firstWeekday }, (_, index) => <span
              className={styles.outsideDay}
              data-outside-month="true"
              aria-hidden="true"
              key={`leading-${index}`}
            />)}
            {visibleDays.map((day, dayIndex) => {
              const label = dayLabel(day.date, locale);
              const isFirstColumn = (firstWeekday + dayIndex) % 7 === 0;
              const position = Math.min(eventPositions[day.date] ?? 0, Math.max(0, day.events.length - 1));
              const move = (offset: number) => setEventPositions(current => ({ ...current, [day.date]: Math.max(0, Math.min(day.events.length - 1, position + offset)) }));
              const eventListId = `calendar-events-${day.date}`;
              return <section
                className={styles.day}
                data-empty={day.events.length === 0 ? "true" : undefined}
                data-upcoming-day={day.events.some((event) => event.effectiveStatus === "scheduled" || event.effectiveStatus === "live") ? "true" : undefined}
                data-first-column={isFirstColumn ? "true" : undefined}
                data-mobile-hidden={(activeDate ? activeDate !== day.date : day.events.length > 0 && day.events.every(event => "allDay" in event && event.allDay !== undefined && event.allDay[0] !== day.date)) ? "true" : undefined}
                key={day.date}
                role="group"
                aria-label={label}
              >
                <header className={styles.dayHeading}>
                  <CalendarDayNumber date={day.date} today={today} />
                  <span>{label}</span>
                  {day.events.length > 1 ? <>
                    <span className={styles.eventPosition} aria-live="polite" aria-atomic="true">{position + 1} / {day.events.length}</span>
                    <button className={styles.viewAll} type="button" aria-haspopup="dialog" onClick={() => setModalDate(day.date)}>{locale === "ko" ? "전체 보기" : translate(locale, localizedMessages.m25184e3d2b84, "View all")}</button>
                  </> : null}
                </header>
                {day.events.length ? (
                  <div className={styles.eventStage} data-multiple={day.events.length > 1 ? "true" : undefined}>
                    <div className={styles.eventList} id={eventListId}
                      onDragStart={event => event.preventDefault()}
                      onPointerDown={event => {
                        suppressClick.current = false;
                        if (event.button !== 0 || !window.matchMedia("(min-width: 64rem)").matches) return;
                        gesture.current = { date: day.date, x: event.clientX, y: event.clientY };
                      }}
                      onPointerMove={event => {
                        const start = gesture.current;
                        if (!start || start.date !== day.date) return;
                        if (Math.abs(event.clientX - start.x) > 12 && Math.abs(event.clientX - start.x) > Math.abs(event.clientY - start.y)) {
                          suppressClick.current = true;
                          event.currentTarget.setPointerCapture?.(event.pointerId);
                        }
                      }}
                      onPointerUp={event => {
                        const start = gesture.current;
                        gesture.current = null;
                        if (!start || start.date !== day.date) return;
                        const dx = event.clientX - start.x;
                        if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(event.clientY - start.y)) {
                          suppressClick.current = true;
                          move(dx < 0 ? 1 : -1);
                        }
                      }}
                      onPointerCancel={() => { gesture.current = null; suppressClick.current = false; }}
                      onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}
                    >
                    {day.events.map((event, index) => renderEvent(event, {
                      isCurrent: index === position,
                      showRelativeTime: isMobileCalendar && activeDate === day.date,
                    }))}
                    </div>
                    {day.events.length > 1 ? <div className={styles.dayControls}>
                      <div className={styles.carouselControls}>
                        <button type="button" aria-label={participation.previousEvent} aria-controls={eventListId} disabled={position === 0} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" size={16} /></button>
                        <button type="button" aria-label={participation.nextEvent} aria-controls={eventListId} disabled={position === day.events.length - 1} onClick={() => move(1)}><ChevronRight aria-hidden="true" size={16} /></button>
                      </div>
                    </div> : null}
                  </div>
                ) : loading ? null : <p className={styles.empty}>{t.empty}</p>}
              </section>;
            })}
            {Array.from({ length: trailingCellCount }, (_, index) => <span
              className={styles.outsideDay}
              data-outside-month="true"
              aria-hidden="true"
              key={`trailing-${index}`}
            />)}
          </div>
          {visibleEventCount === 0 && !loading ? <p className={styles.monthEmpty} role="status">{t.empty}</p> : null}
          {hasVisibleReservation ? <LiveReservationLegend locale={locale} className={styles.calendarLegend} /> : null}
        </section>
      </FanContentContainer>
      <Dialog open={Boolean(modalDay)} onClose={() => setModalDate(null)} labelledBy="calendar-dialog-title" backdropClassName={styles.modalBackdrop} contentClassName={styles.modal}>
        <header className={styles.modalHeader}>
          <h2 id="calendar-dialog-title">{modalDay ? dayLabel(modalDay.date, locale) : ""}</h2>
          <button type="button" onClick={() => setModalDate(null)} aria-label={locale === "ko" ? "닫기" : translate(locale, localizedMessages.m0e5f178b1634, "Close")}><X aria-hidden="true" size={20} /></button>
        </header>
        <div className={styles.modalEvents}>{modalDay?.events.map(event => renderEvent(event, { showRelativeTime: true }))}</div>
      </Dialog>
    </>
  );
  return embedded ? content : <FanAppFrame locale={locale} mainId="live-calendar-main" currentPath="/live/calendar">{content}</FanAppFrame>;
}
