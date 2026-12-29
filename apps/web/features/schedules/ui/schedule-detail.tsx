"use client";
import { TranslatedText } from "@/features/content-safety/ui/use-automatic-translation";
import { useEffect, useState } from "react";
import type { Route } from "next";
import { z } from "zod";
import { CalendarDays, ChevronLeft, ChevronRight, Share2 } from "@/components/fan-ui/fan-icons";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { FanAppFrame } from "@/components/fan-shell/fan-app-shell";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading, FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { MediaFill } from "@/components/fan-ui/media-fill";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { BroadcastList } from "@/features/commerce/ui/broadcast-list";
import { platformName } from "@/features/commerce/ui/commerce-copy";
import { brandHref } from "@/features/commerce/domain/brand-href";
import { useFanpageResource } from "@/features/fanpage/ui/use-fanpage-resource";
import { participationCopy } from "@/i18n/catalogs/features__schedules__ui__participation";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { localScheduleTime, allDayRange, allDayDates } from "../domain/schedule-time";
import { scheduleDetailSchema, type ScheduleDetail as Item } from "../domain/participation";
import { ActionFeedback, useParticipationAction } from "./participation-ui";
import { scheduleDetailCopy } from "./schedule-detail-copy";
import styles from "./schedule-detail.module.css";

const parse = (value: unknown) => scheduleDetailSchema.parse(value);
const DAY = 86_400_000;
type Phase = "upcoming" | "live" | "ended";
export function schedulePhase(item: Pick<Item, "startsAt" | "endsAt">, now: number): Phase {
  return now < Date.parse(item.startsAt) ? "upcoming" : now < Date.parse(item.endsAt) ? "live" : "ended";
}

/** The clock the page reads. It only has to move the page from one phase to the next; the countdown keeps its own second tick. */
function useNow(interval: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), interval); return () => window.clearInterval(timer); }, [interval]);
  return now;
}

/** `2일 4시간` until the last day, then `03:12:45` counting down each second. */
export function countdownText(ms: number, locale: AppLocale) {
  const left = Math.max(0, ms);
  if (left >= DAY) {
    const unit = (value: number, unit: "day" | "hour") => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(value);
    const days = Math.floor(left / DAY), hours = Math.floor((left % DAY) / 3_600_000);
    return hours ? `${unit(days, "day")} ${unit(hours, "hour")}` : unit(days, "day");
  }
  const seconds = Math.floor(left / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
}

function Countdown({ startsAt, locale }: { startsAt: string; locale: AppLocale }) {
  const now = useNow(1000), t = scheduleDetailCopy(locale);
  return <FanText role="meta" className={styles.countdown}>{t.fill(t.startsIn, { time: countdownText(Date.parse(startsAt) - now, locale) })}</FanText>;
}

export function ScheduleDetail(props: { id: string; locale: AppLocale }) { const auth = usePrivy(); return <Detail key={`${auth.user?.id ?? "guest"}:${props.id}:${props.locale}`} {...props} />; }

function Frame({ locale, children }: { locale: AppLocale; children: React.ReactNode }) {
  return <FanAppFrame locale={locale} currentPath="/live" mainId="schedule-main"><main className={styles.page} id="schedule-main" tabIndex={-1}>{children}</main></FanAppFrame>;
}

function Loading({ locale }: { locale: AppLocale }) {
  return <div className={styles.layout} data-hero="" aria-busy="true"><FanSkeletonStatus locale={locale} />
    <FanSkeleton shape="block" className={styles.hero} />
    <div className={styles.body}><FanSkeleton width={160} height={24} /><FanSkeleton width="80%" height={31} /><FanSkeleton width="60%" height={48} /><FanSkeleton shape="block" width={200} height={44} /></div>
  </div>;
}

function Detail({ id, locale }: { id: string; locale: AppLocale }) {
  const c = participationCopy(locale), t = scheduleDetailCopy(locale), action = useParticipationAction(), [saved, setSaved] = useState(false);
  const resource = useFanpageResource(`/api/schedules/${id}?locale=${toContentLocale(locale)}`, parse);
  const [heroFailed, setHeroFailed] = useState(false);
  const now = useNow(15_000);
  const back = (month: string | null, slug: string | null) => <FanAction variant="text" leadingIcon={<FanIcon icon={ChevronLeft} size={20} />}
    href={`/live/calendar?${new URLSearchParams({ ...(month ? { month } : {}), ...(slug ? { celebrity: slug } : {}), locale })}`}>{t.calendar}</FanAction>;
  if (resource.state.status === "loading") return <Frame locale={locale}>{back(null, null)}<Loading locale={locale} /></Frame>;
  if (resource.state.status === "error") {
    const missing = resource.state.code.includes("NOT_FOUND");
    return <Frame locale={locale}>{back(null, null)}{missing
      ? <FanState kind="empty" title={t.notFound} />
      : <FanState kind="error" title={t.error} actions={<FanAction onClick={resource.retry}>{c.retry}</FanAction>} />}</Frame>;
  }
  const item = resource.state.data, broadcast = item.broadcast;
  const phase = schedulePhase(item, now), cancelled = item.status === "cancelled";
  const zone = item.timeZone;
  const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const allDay = allDayDates(item.startsAt, item.endsAt, zone);
  const range = allDay ? allDayRange(allDay, locale, { month: "long", day: "numeric", weekday: "short" }) : new Intl.DateTimeFormat(locale, { calendar: "gregory", month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit", timeZone: zone,
    ...(viewerZone === zone ? {} : { timeZoneName: "short" as const }) }).formatRange(new Date(item.startsAt), new Date(item.endsAt));
  const tile = { month: new Intl.DateTimeFormat(locale, { calendar: "gregory", month: "short", timeZone: zone }).format(new Date(item.startsAt)),
    day: new Intl.DateTimeFormat(locale, { calendar: "gregory", day: "numeric", timeZone: zone }).formatToParts(new Date(item.startsAt)).find(part => part.type === "day")?.value ?? "" };
  const platform = broadcast ? platformName(broadcast.platform, locale) : null;
  const watchHref = broadcast?.url ?? item.officialSourceUrl;
  const calendar = new URL("https://calendar.google.com/calendar/render");
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  calendar.searchParams.set("action", "TEMPLATE"); calendar.searchParams.set("text", item.title); calendar.searchParams.set("dates", (allDay ? [item.startsAt, item.endsAt].map(value => localScheduleTime(value, zone).slice(0, 10).replaceAll("-", "")) : [stamp(item.startsAt), stamp(item.endsAt)]).join("/"));
  calendar.searchParams.set("details", `${item.description}\n${item.officialSourceUrl}`); calendar.searchParams.set("location", item.location);
  const hero = broadcast?.thumbnailUrl && !heroFailed ? broadcast.thumbnailUrl : null;

  async function share() {
    const url = window.location.href;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: item.title, url }); return; } catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); showFanToast({ title: t.copied, tone: "success" }); } catch { showFanToast({ title: t.copyFailed, tone: "error" }); }
  }

  const toggleSubscription = async () => {
    const result = await action.run(`/api/schedules/${id}/subscription`, "PUT", { subscribed: !item.subscribed }, value => z.object({ scheduleId: z.string().uuid(), subscribed: z.boolean() }).parse(value));
    if (result) { setSaved(true); resource.retry(); }
  };
  const watchLabel = platform ? t.fill(t.watchOn, { platform }) : c.open;
  // The one highlighted action of each state: a reminder before, the platform while on air, the replay after.
  // Clickmate keeps no replay we could confirm; after it ends its page is opened as the source instead.
  const primary: { label: string; href?: string; onClick?: () => void; disabled?: boolean } | null = cancelled ? null
    : phase === "upcoming" ? (!action.authenticated ? { label: t.loginSubscribe, onClick: () => action.login() }
      : { label: item.subscribed ? c.unsubscribe : c.subscribe, onClick: () => void toggleSubscription(), disabled: action.busy || !action.ready })
    : phase === "live" ? { label: watchLabel, href: watchHref }
    : broadcast && broadcast.platform !== "clickmate" ? { label: t.fill(t.replayOn, { platform: platform! }), href: broadcast.url } : null;
  const actions = <>
    {primary && (primary.href
      ? <FanAction variant="primary" href={primary.href} external>{primary.label}</FanAction>
      : <FanAction variant="primary" disabled={primary.disabled} onClick={primary.onClick}>{primary.label}</FanAction>)}
    {!cancelled && phase === "upcoming" && <><FanAction href={calendar.toString()} external leadingIcon={<FanIcon icon={CalendarDays} size={20} />}>{t.addCalendar}</FanAction><FanAction href={watchHref} external>{watchLabel}</FanAction></>}
    {!primary && <FanAction href={item.officialSourceUrl} external>{c.open}</FanAction>}
  </>;
  const tag = cancelled ? <FanTag tone="neutral">{c.cancelled}</FanTag>
    : phase === "live" && item.kind === "broadcast" ? <FanTag tone="fan">{t.live}</FanTag>
    : phase === "ended" ? <FanTag tone="neutral">{t.ended}</FanTag> : null;
  const status = cancelled ? null
    : phase === "upcoming" ? <Countdown startsAt={item.startsAt} locale={locale} />
    : phase === "live" ? null
    : <FanText role="meta">{item.kind === "broadcast" ? t.broadcastEnded : t.scheduleEnded}</FanText>;

  return <Frame locale={locale}>
    {back(localScheduleTime(item.startsAt, "Asia/Seoul").slice(0, 7), item.celebritySlug)}
    <article className={styles.layout} data-hero={hero ? "" : undefined} data-phase={cancelled ? "cancelled" : phase}>
      <div className={styles.side}>
      {hero && <MediaFill src={hero} className={styles.hero}><img src={hero} alt="" referrerPolicy="no-referrer" decoding="async" onError={() => setHeroFailed(true)} /></MediaFill>}
      <Link className={styles.creator} href={creatorHomeHref(item.celebritySlug, locale) as Route}>
        <CreatorAvatar slug={item.celebritySlug} src={item.creatorImageUrl} size={40} photos={undefined} />
        <FanText role="item" className={styles.creatorName}>{item.celebrityName}</FanText>
        <FanText role="meta" className={styles.creatorLink}>{t.fanpage}<FanIcon icon={ChevronRight} size={16} /></FanText>
      </Link>
      </div>
      <div className={styles.main}>
      <div className={styles.body}>
        <div className={styles.source}>
          {tag}
          {broadcast?.brandLogoUrl && <img className={styles.logo} src={broadcast.brandLogoUrl} alt="" width={24} height={24} referrerPolicy="no-referrer" />}
          <FanText role="meta" className={styles.sourceText}>
            {broadcast?.brandName && broadcast.brandSlug
              ? <Link className={styles.brand} href={brandHref(item.celebritySlug, broadcast.brandSlug, locale) as Route}>{broadcast.brandName}<FanIcon icon={ChevronRight} size={16} /></Link>
              : broadcast?.brandName ? <span className={styles.brand}>{broadcast.brandName}</span> : null}
            <span>{platform ?? c[item.kind]}</span>
          </FanText>
          <FanIconButton className={styles.share} aria-label={t.share} onClick={() => void share()}><FanIcon icon={Share2} size={20} /></FanIconButton>
        </div>
        <FanHeading as="h1"><TranslatedText text={item.title} locale={locale} controls={false} /></FanHeading>
        <div className={styles.when}>
          <span className={styles.tile} aria-hidden="true"><FanText role="meta">{tile.month}</FanText><FanText role="item" className={styles.tileDay}>{tile.day}</FanText></span>
          <span className={styles.whenText}><FanText role="item" as="time" dateTime={item.startsAt}>{range}</FanText>{status}</span>
        </div>
        <div className={styles.actions}>{actions}</div>
        <ActionFeedback locale={locale} error={action.error} saved={saved} />
        {!broadcast && (item.location || item.participationInstructions) && <dl className={styles.facts}>
          {item.location && <><FanText role="label" as="dt">{c.location}</FanText><FanText role="body" as="dd">{item.location}</FanText></>}
          {item.participationInstructions && <><FanText role="label" as="dt">{c.instructions}</FanText><FanText role="body" as="dd"><TranslatedText text={item.participationInstructions} locale={locale} /></FanText></>}
        </dl>}
        {item.description.trim() && <TranslatedText as="p" className={styles.description} text={item.description} locale={locale} />}
      </div>
      {item.otherBroadcasts.length > 0 && <section className={styles.others} aria-labelledby="schedule-others">
          <FanSectionHeader id="schedule-others" title={t.fill(t.others, { name: item.celebrityName })} />
          <BroadcastList items={item.otherBroadcasts} locale={locale} now={now} />
        </section>}
      </div>
    </article>
  </Frame>;
}
