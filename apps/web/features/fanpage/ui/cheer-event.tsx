"use client";

import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { useEffect, useId, useRef, useState } from "react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import Image from "next/image";
import { bypassImageOptimization } from "@/components/fan-ui/public-image-policy";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDisplay } from "@/components/fan-ui/fan-display";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import type { Route } from "next";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { X, Coffee, CreditCard } from "lucide-react";
import type { AppLocale } from "@/i18n/locales";
import { toContentLocale } from "@/i18n/locales";
import { AccessibleOverlay } from "@/components/ui/overlay/accessible-overlay";
import { useByUsSession } from "@/components/byus-session-provider";
import { cheerEventRewardsResponseSchema, type CheerEventRewardsResponse } from "../domain/cheer-event";
import { cheerEventCopy, eventText } from "../domain/cheer-event-copy";
import { fanPageHref } from "../domain/board-navigation";
import { PhotocardReward } from "./cheer-event-photocard";
import { CheerComments } from "./cheer-comments";
import { claimAutoModalSlot } from "@/features/notice/auto-modal-policy";
import { useCommunityResource } from "./use-community-resource";
import styles from "./cheer-event.module.css";

export type CheerEvent = NonNullable<CheerEventRewardsResponse["event"]>;
type EventProps = { event: CheerEvent; slug: string; name: string; locale: AppLocale };
const parseEvent = (body: unknown) => cheerEventRewardsResponseSchema.parse(body);
export function useCheerEvent(slug: string, locale: AppLocale, initialEvent?: CheerEvent | null) {
  const resource = useCommunityResource(`/api/celebrities/${slug}/cheer-event?locale=${toContentLocale(locale)}&rewards=1`, parseEvent, true);
  const event = resource.state.status === "ready" && resource.state.data.event?.creatorSlug === slug ? resource.state.data.event : resource.state.status === "loading" && initialEvent?.creatorSlug === slug ? { ...initialEvent, participation: null, photocard: initialEvent.photocard ? { ...initialEvent.photocard, eligible: null } : null } : null;
  const [clock, setClock] = useState(Date.now);
  const refresh = useRef(resource.retry);
  useEffect(() => { refresh.current = resource.retry; }, [resource.retry]);
  const opensAt = event?.reservationOpensAt, closesAt = event?.reservationClosesAt;
  const available = event?.reservationAvailable, campaignId = event?.campaignId;
  useEffect(() => {
    if (!opensAt || !closesAt) return;
    const boundary = [opensAt, closesAt].map(Date.parse).filter(at => at > Date.now()).sort((a, b) => a - b)[0];
    const sync = window.setTimeout(() => setClock(Date.now()), 0);
    const timer = boundary ? window.setTimeout(() => { setClock(Date.now()); refresh.current(); }, Math.min(boundary - Date.now() + 1, 2_147_483_647)) : undefined;
    return () => { window.clearTimeout(sync); window.clearTimeout(timer); };
  }, [opensAt, closesAt, available, campaignId]);
  return { event: event ? { ...event, reservationAvailable: event.reservationAvailable && event.status === "open" && clock >= Date.parse(event.reservationOpensAt) && clock < Date.parse(event.reservationClosesAt), ...(resource.refreshFailed ? { participation: null, photocard: event.photocard ? { ...event.photocard, eligible: null } : null } : {}) } : null, status: resource.state.status === "loading" && event ? "ready" as const : resource.state.status, refreshFailed: resource.refreshFailed, refresh: resource.retry };
}
export function CheerEventFeedback({ status, refreshFailed, refresh, locale }: Pick<ReturnType<typeof useCheerEvent>, "status" | "refresh"> & { refreshFailed?: boolean; locale: AppLocale }) {
  const copy = cheerEventCopy(locale);
  if (status === "ready" && !refreshFailed) return null;
  if (status === "loading") return <FanSkeletonRows rows={2} ariaLabel={copy.loading} />;
  return <FanState kind="error" title={refreshFailed ? copy.refreshError : copy.loadError} actions={<FanAction variant="neutral" onClick={refresh}>{copy.retry}</FanAction>} />;
}
export function cheerEventHref(slug: string, locale: AppLocale) { return fanPageHref(slug, locale, "events").replace("#celebrity-content", "#event-cheers") as Route; }
export function localEventDay(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
export function cheerEventStorageKey(campaignId: string, creatorSlug: string, date = new Date()) { return `kyaa:cheer-event:${campaignId}:${creatorSlug}:${localEventDay(date)}`; }

function EntryAction({ event, slug, locale, onClick }: Pick<EventProps, "event" | "slug" | "locale"> & { onClick?: () => void }) {
  const copy = cheerEventCopy(locale, Boolean(event.photocard));
  return <Link className={styles.primary} href={cheerEventHref(slug, locale)} onClick={onClick}>{copy.cta}<span className={styles.entryTag}>{copy.autoEntry}</span></Link>;
}
function EventDate({ event, locale }: Pick<EventProps, "event" | "locale">) {
  const date = new Intl.DateTimeFormat(locale, { calendar: "gregory", year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" });
  return <span className={styles.date}>{cheerEventCopy(locale).period} · <time dateTime={event.entryOpensAt}>{date.format(new Date(event.entryOpensAt))}</time> – <time dateTime={event.entryClosesAt}>{date.format(new Date(event.entryClosesAt))}</time></span>;
}
function DoubleReward({ locale, event }: Pick<EventProps, "locale" | "event">) {
  const copy = cheerEventCopy(locale, Boolean(event.photocard));
  return <div className={styles.doubleReward} lang={locale}><strong>{copy.double}</strong><p>{event.reservationAvailable ? <>{copy.optional}<br />{copy.reserveIntro}</> : copy.reservationClosed}</p></div>;
}
function Prizes({ event, locale, name, compact = false }: Pick<EventProps, "event" | "locale" | "name"> & { compact?: boolean }) {
  const copy = cheerEventCopy(locale, Boolean(event.photocard));
  return <div className={`${styles.prizes} ${compact ? styles.compactPrizes : ""}`}>
    {event.photocard && <article className={styles.prize}><div className={styles.rewardArtwork}><CreditCard aria-hidden="true" /><span>KYAA WAVE</span></div><div className={styles.prizeText}><h3>{copy.photocard}</h3><p>{copy.allEntrants}</p>{!compact && <PhotocardReward photocard={event.photocard} locale={locale} name={name} />}</div></article>}
    {event.prizes.map(prize => <article className={styles.prize} key={prize.benefitId}>
    {prize.kind !== "coffee_chat" && (prize.imageUrl || prize.kind === "hotel_coffee") ? <div className={styles.prizeImage}><Image unoptimized={prize.imageUrl ? bypassImageOptimization(prize.imageUrl) : false} sizes={compact ? "(max-width: 767px) 40vw, 240px" : "(max-width: 767px) 100vw, 560px"} src={prize.imageUrl ?? "/images/kyaa-wave/eliena-cafe-01.jpg"} alt="" width={1400} height={580} /></div> : <div className={styles.rewardArtwork}>{prize.kind === "coffee_chat" ? <Coffee aria-hidden="true" /> : <CreditCard aria-hidden="true" />}<span>{prize.kind === "coffee_chat" ? "CHANGHA" : "KYAA WAVE"}</span></div>}
    <div className={styles.prizeText}><h3>{prize.kind === "coffee_chat" ? copy.coffeeChat : prize.kind === "hotel_coffee" ? copy.eliena : prize.title}</h3><p>{copy.winners.replace("{count}", String(prize.winnerQuantity))}</p>{!compact && prize.kind === "coffee_chat" && <p>{copy.coffeeChatSchedule}</p>}</div>
  </article>)}</div>;
}
function PromotionContent(props: EventProps & { onClick?: () => void }) {
  const copy = cheerEventCopy(props.locale, Boolean(props.event.photocard));
  return <><div className={styles.promotionHeading}><p className={styles.eyebrow}>KYAA WAVE · {copy.deadline} · <time dateTime={props.event.entryClosesAt}>{new Intl.DateTimeFormat(props.locale, { calendar: "gregory", year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(props.event.entryClosesAt))}</time></p><FanHeading as="h2"><FanDisplay role="title">{eventText(copy.title, props.name)}</FanDisplay></FanHeading></div><div className={styles.promotionRewards}><DoubleReward locale={props.locale} event={props.event} /><Prizes {...props} compact /></div><div className={styles.promotionAction}><EntryAction {...props} onClick={props.onClick} /></div></>;
}
export function CheerEventBanner(props: EventProps) {
  if (props.event.status !== "open") return null;
  return <section className={styles.banner} aria-label={`KYAA WAVE · ${props.name}`}><PromotionContent {...props} /></section>;
}
export function CheerEventSidebar(props: EventProps) {
  if (props.event.status !== "open") return null;
  return <aside className={styles.sidebar}><PromotionContent {...props} /></aside>;
}
export function CheerEventDetail(props: EventProps & { onPosted: () => void }) {
  const { event, slug, name, locale, onPosted } = props, copy = cheerEventCopy(locale, Boolean(event.photocard));
  const liveHref = `/live/${encodeURIComponent(event.liveSlug)}?locale=${locale}` as Route;
  return <section className={styles.detail} aria-label={`KYAA WAVE · ${name}`}>
    <header className={styles.detailHero}><div><div className={styles.heroMeta}><span className={styles.rewardPill}>{event.reservationAvailable ? copy.optional : copy.liveSchedule} {event.reservationAvailable && <b>{copy.double}</b>}</span><EventDate {...props} /></div><h2>{eventText(copy.detailTitle, name)}</h2><p>{copy.intro}</p>{event.status === "open" && <EntryAction {...props} />}{event.status !== "open" && <p role="status">{event.status === "closed" ? copy.closed : copy.upcoming}</p>}</div><Image sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 560px" className={styles.creatorPhoto} src={`/images/kyaa-wave/${slug === "wena" ? "wena-group.webp" : "changha-landscape.webp"}`} width={slug === "wena" ? 2560 : 1672} height={slug === "wena" ? 2034 : 940} alt={name} /></header>
    <section className={styles.reservation} lang={locale}><strong className={styles.double}>{copy.double}</strong><div><p className={styles.eyebrow}>{event.reservationAvailable ? copy.optional : copy.liveSchedule}</p><h3>{event.participation?.reserved ? copy.reserved : event.reservationAvailable ? copy.reserve : copy.viewLive}</h3><p>{event.reservationAvailable ? copy.reserveIntro : copy.reservationClosed}</p><p>{copy.liveSchedule} · <time dateTime={event.liveStartsAt}>{new Intl.DateTimeFormat(locale, { calendar: "gregory", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(event.liveStartsAt))} KST</time></p></div><Link className={styles.reserveButton} href={liveHref}>{event.participation?.reserved ? copy.reserved : event.reservationAvailable ? copy.reserve : copy.viewLive}{event.reservationAvailable && <span>{copy.double}</span>}</Link></section>
    <section className={styles.gifts}><h2>{copy.prizes}</h2><p>{copy.prizesIntro}</p><Prizes {...props} /></section>
    <div className={styles.entryLayout}><div><header className={styles.cheerIntro}><Image sizes="(max-width: 767px) 80px, (max-width: 1023px) 100px, 120px" src={`/images/kyaa-wave/${slug === "wena" ? "wena-profile.webp" : "changha-cheer.jpg"}`} width={160} height={160} alt="" /><div><p className={styles.eyebrow}>TO. {name}</p><h2>{eventText(copy.cheerTitle, name)}</h2><p>{copy.prizesIntro}</p></div></header>{event.participation?.entered && <p className={styles.confirmed} role="status">{copy.entered}{event.participation.reserved && <> · {copy.reserved} · {copy.double}</>}</p>}<CheerComments {...{ slug, name, locale, onPosted }} eventPresentation submissionClosed={event.status !== "open"} returnTo={cheerEventHref(slug, locale)} /></div><aside className={styles.rules}><h2>{copy.rules}</h2><p>{copy.prizesIntro}</p><h3>{copy.optional}</h3><p>{event.reservationAvailable ? copy.reserveIntro : copy.reservationClosed}</p><h3>{copy.result}</h3><hr /><p>{copy.terms}</p><p>{copy.earlyClose}</p><EventDate {...props} /></aside></div>
  </section>;
}

/** Wait for authentication, other overlays, and ongoing input before opening a campaign. */
export function CheerEventModal(props: EventProps & { enabled: boolean }) {
  return <ModalForCampaign key={`${props.event.campaignId}:${props.slug}`} {...props} />;
}
function ModalForCampaign(props: EventProps & { enabled: boolean }) {
  const auth = usePrivy(), session = useByUsSession();
  const [open, setOpen] = useState(false), [checked, setChecked] = useState(false);
  const [day, setDay] = useState(localEventDay);
  const shown = useRef(new Set<string>()), openRef = useRef(false);
  const titleId = useId(), copy = cheerEventCopy(props.locale, Boolean(props.event.photocard));
  const key = cheerEventStorageKey(props.event.campaignId, props.slug);
  useEffect(() => {
    const check = () => {
      const today = localEventDay();
      setDay(today);
      if (!props.enabled || !auth.ready || !session.ready || props.event.status !== "open" || openRef.current || shown.current.has(key)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [data-overlay-host]') || document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')) return;
      try { if (localStorage.getItem(key) === "hidden") return; } catch { /* Storage is optional; closing and navigation always work. */ }
      if (!claimAutoModalSlot(key)) return;
      shown.current.add(key); openRef.current = true; setChecked(false); setOpen(true);
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    const interval = window.setInterval(check, 30_000);
    window.addEventListener("focus", check); document.addEventListener("focusout", check); document.addEventListener("visibilitychange", check);
    return () => { observer.disconnect(); window.clearInterval(interval); window.removeEventListener("focus", check); document.removeEventListener("focusout", check); document.removeEventListener("visibilitychange", check); };
  }, [props.enabled, props.event.status, auth.ready, session.ready, key, day]);
  function close() {
    if (checked) { try { localStorage.setItem(key, "hidden"); } catch { /* Storage is optional. */ } }
    openRef.current = false; setOpen(false);
  }
  if (!props.enabled || props.event.status !== "open") return null;
  return <AccessibleOverlay open={open} onClose={close} labelledBy={titleId} backdropClassName={styles.backdrop} contentClassName={styles.modal}>
    <header className={styles.modalHeader}><h2 id={titleId}>{eventText(copy.modalTitle, props.name)}</h2><button type="button" aria-label={copy.close} onClick={close}><X aria-hidden="true" /></button></header>
    <div className={styles.modalPromotion}><PromotionContent {...props} onClick={close} /></div>
    <footer className={styles.modalFooter}><label><input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />{copy.hideToday}</label><button type="button" onClick={close}>{copy.close}</button></footer>
  </AccessibleOverlay>;
}
