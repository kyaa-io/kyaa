"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FanAction, FanActionStatus } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { FanDisclosure } from "@/components/fan-ui/fan-collapsible";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanRewardPop } from "@/components/fan-ui/fan-motion";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { ArrowUpRight, Camera, Check, Copy, MapPin } from "@/components/fan-ui/fan-icons";
import Link from "@/components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { fanLoginHref } from "@/components/login-href";
import { useByUsSession } from "@/components/byus-session-provider";
import { useAccountSettledAuth } from "@/features/auth/client/account-settled-auth";
import { ParticipationScanner } from "@/features/connect/kyaa-wave-participation-scanner";
import { HomeNoticeParticipation } from "@/features/home/ui/home-notice-participation";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { GROUP_WALLET_CHANGED_EVENT } from "@/features/groups/ui/wallet-events";
import { formatMileage } from "@/i18n/format-mileage";
import type { AppLocale } from "@/i18n/locales";
import {
  POPUP_STAMP_CODE_PATTERN, popupStampCheckInSchema, popupStampCodeFromQr, popupStampPath, popupStampShareSchema, popupStampStateSchema,
  type PopupStampBooth, type PopupStampPrize, type PopupStampReward, type PopupStampState,
} from "../domain/popup-stamp";
import { trackCheckIn, type CheckInOutcome } from "./check-in-analytics";
import { popupStampCopy } from "./copy";
import { popupTourCopy, type PopupTourCopy } from "./tour-copy";
import { StampBurst } from "./stamp-burst";
import styles from "./popup-stamp.module.css";

const seoul = "Asia/Seoul";
const ART = "/images/events/fleno-holiday-2026";
/** The poster lettering of a tour, exported from Figma as outlines (the poster serif is not a site font). A tour without it gets plain headings. */
const POSTER_TYPE: Record<string, true> = { "fleno-holiday-2026": true };
/** Tree board (Figma 8:2090 / 3:368): bottom row left to right, then the middle row right to left, then the star. Brand keys of this tour;
 * any other tour walks its booths in position order. */
const TREE_PATH: Record<string, string[]> = { "fleno-holiday-2026": ["tose", "f8ke-chemical-club", "fleno", "le-yiel", "lunecave"] };

function dayLabel(locale: AppLocale, value: string) {
  return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", weekday: "short", timeZone: seoul }).format(new Date(value));
}
function dateTimeLabel(locale: AppLocale, value: string) {
  return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: seoul }).format(new Date(value));
}
/** 12.24, the poster's date form, in Seoul time. */
function stampDate(value: string) {
  const parts = new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", timeZone: seoul }).formatToParts(new Date(value));
  return `${parts.find(part => part.type === "month")?.value}.${parts.find(part => part.type === "day")?.value}`;
}
const naverSearch = (address: string) => `https://map.naver.com/p/search/${encodeURIComponent(address)}`;
const kakaoSearch = (address: string) => `https://map.kakao.com/?q=${encodeURIComponent(address)}`;
const googleSearch = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** A step that never answers (a stalled token refresh, a dropped connection) must free the button and say so. */
const REQUEST_TIMEOUT_MS = 8_000;
class StepTimeout extends Error {}
async function withinTimeout<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new StepTimeout()); }, REQUEST_TIMEOUT_MS); });
  try { return await Promise.race([run(controller.signal), expired]); }
  finally { clearTimeout(timer); }
}
/** A stall, a dropped connection or an abort: the person can simply try again. A server answer that is not ok is a plain failure. */
const isSlow = (error: unknown) => error instanceof StepTimeout || error instanceof TypeError || (error instanceof DOMException && error.name === "AbortError");

/** Codes this tab already sent for a booth QR address. sessionStorage survives the router re-creating the page on back/forward; the Set only stands in when storage is blocked. */
const handledCodes = new Set<string>();
const handledKey = (slug: string, code: string) => `popup-stamp:handled:${slug}:${code}`;
function rememberHandledCode(slug: string, code: string) {
  try { window.sessionStorage.setItem(handledKey(slug, code), "1"); } catch { handledCodes.add(handledKey(slug, code)); }
}
function forgetHandledCode(slug: string, code: string) {
  handledCodes.delete(handledKey(slug, code));
  try { window.sessionStorage.removeItem(handledKey(slug, code)); } catch { /* nothing stored */ }
}
function wasHandledCode(slug: string, code: string) {
  try { return window.sessionStorage.getItem(handledKey(slug, code)) === "1"; } catch { return handledCodes.has(handledKey(slug, code)); }
}
/**
 * The server answers 403 for a valid token until the new member's account row exists (sign-in synchronization still running).
 * The screen already waits for the account before it sends (useAccountSettledAuth); this is the safety net when the 403 comes anyway.
 * It asks again at once when the synchronization ends (kyaa:login-synchronized), otherwise every ACCOUNT_PENDING_POLL_MS, and it gives up
 * after ACCOUNT_PENDING_GRACE_MS when no synchronization is running (a 403 that will not clear) or after ACCOUNT_PENDING_MAX_WAIT_MS at the latest.
 */
const ACCOUNT_PENDING_POLL_MS = 2_500;
const ACCOUNT_PENDING_GRACE_MS = 7_500;
const ACCOUNT_PENDING_MAX_WAIT_MS = 60_000;
function untilAccountSignal(ms: number): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); window.removeEventListener("kyaa:login-synchronized", done); resolve(); };
    const timer = setTimeout(done, ms);
    window.addEventListener("kyaa:login-synchronized", done);
  });
}

type Message = { tone: "ok" | "error"; text: string };
type Earned = { key: number; reward: PopupStampReward; origin: HTMLElement | null };

export function PopupStampPage({ initial, locale, initialCode }: { initial: PopupStampState; locale: AppLocale; initialCode: string | null }) {
  const auth = useAccountSettledAuth();
  const synchronizing = !useByUsSession().ready;
  return <Tour key={auth.user?.id ?? "guest"} initial={initial} locale={locale} initialCode={initialCode} auth={auth} synchronizing={synchronizing} />;
}

function SectionHead({ id, title, meta, node }: { id: string; title: string; meta?: ReactNode; node?: string }) {
  return <div className={styles.sectionHead} data-figma-node={node}>
    <FanHeading as="h2" id={id}>{title}</FanHeading>
    {meta != null && <FanText role="label" className={styles.sectionMeta}>{meta}</FanText>}
  </div>;
}

function Tour({ initial, locale, initialCode, auth, synchronizing }: { initial: PopupStampState; locale: AppLocale; initialCode: string | null; auth: ReturnType<typeof useAccountSettledAuth>; synchronizing: boolean }) {
  const copy = popupStampCopy[locale], tc = popupTourCopy[locale];
  const { ready, authenticated, getAccessToken } = auth;
  const synchronizingRef = useRef(synchronizing);
  useEffect(() => { synchronizingRef.current = synchronizing; }, [synchronizing]);
  const [state, setState] = useState(initial);
  const [code, setCode] = useState(initialCode ?? "");
  const [busy, setBusy] = useState(false);
  // The server draws the signed-out board; until the person's own stamps are read, the board says it is loading instead of showing 0.
  const [stateRead, setStateRead] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [scanning, setScanning] = useState(false);
  const [mapSheet, setMapSheet] = useState(false);
  const [burst, setBurst] = useState<{ key: number; label: string } | null>(null);
  const [earned, setEarned] = useState<Earned | null>(null);
  // Stable, so a re-render (status line, stamp burst) does not restart the pop's 2.6 s timer.
  const clearEarned = useCallback(() => setEarned(null), []);
  const pendingCode = useRef(initialCode);
  const reportedGuestQr = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const locked = useRef(false);
  const submitRef = useRef<HTMLDivElement>(null);
  const path = popupStampPath(state.slug);
  const endpoint = `/api/events/popup/${state.slug}`;
  const loginHref = fanLoginHref(locale, `${path}?locale=${locale}${initialCode ? `&code=${initialCode}` : ""}`);
  const stamped = state.booths.filter(booth => booth.checkedAt).length;
  const total = state.booths.length;
  const opensLater = now < Date.parse(state.startsAt), ended = now >= Date.parse(state.endsAt);
  const announceDate = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", weekday: "short", timeZone: seoul }).format(new Date(`${state.announceOn}T12:00:00+09:00`));
  const hours = `${dayLabel(locale, state.startsAt)} – ${dayLabel(locale, state.endsAt)} ${state.hours}`;
  const host = state.booths.find(booth => booth.pageSlug && booth.pageSlug === state.hostPageSlug);
  const winners = state.prizes.reduce((sum, prize) => sum + prize.quantity, 0);
  const korean = locale === "ko";

  const refresh = useCallback(() => withinTimeout(async signal => {
    const token = await getAccessToken();
    if (!token) return;
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` }, signal });
    if (response.ok) setState(popupStampStateSchema.parse(await response.json()));
  }), [endpoint, getAccessToken]);

  const showEarned = useCallback((reward: PopupStampReward | undefined, origin: HTMLElement | null) => {
    if (!reward) return;
    if (reward.points > 0) {
      setEarned({ key: Date.now(), reward, origin });
      // Share and check-in answer through a plain fetch: tell the header chip the balance changed (same event a friend request's write fires).
      window.dispatchEvent(new Event(GROUP_WALLET_CHANGED_EVENT));
    }
    else if (reward.skippedReason === "passport_required" && host) showFanToast({ title: tc.passportHint(host.brandName), tone: "neutral" });
    else if (reward.skippedReason === "daily_limit") showFanToast({ title: tc.dailyLimit, tone: "neutral" });
  }, [host, tc]);

  const checkIn = useCallback(async (value: string, method: "code" | "qr") => {
    if (locked.current) return;
    let outcome: CheckInOutcome = "error";
    locked.current = true; setBusy(true); setMessage(null);
    try {
      // The token and the request each get their own limit; the saved stamp is shown the moment the answer arrives.
      // A 403 means the new member's account row does not exist yet (sign-in synchronization still running): ask again before calling it a failure.
      const send = async () => {
        const token = await withinTimeout(() => getAccessToken());
        if (!token) { outcome = "login_required"; throw Error(); }
        return withinTimeout(async signal => {
          const response = await fetch(`${endpoint}/check-in`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ code: value, method }), signal });
          if (response.status === 403) return null;
          if (!response.ok) {
            if (response.status === 401) outcome = "login_required";
            if (response.status === 429) outcome = "rate_limited";
            throw Error();
          }
          return popupStampCheckInSchema.parse(await response.json());
        });
      };
      let answer = await send();
      const askedAt = Date.now();
      while (answer === null) {
        const waited = Date.now() - askedAt;
        if (waited >= ACCOUNT_PENDING_MAX_WAIT_MS || (!synchronizingRef.current && waited >= ACCOUNT_PENDING_GRACE_MS)) break;
        await untilAccountSignal(ACCOUNT_PENDING_POLL_MS);
        answer = await send();
      }
      if (answer === null) throw Error();
      outcome = answer;
      const result = answer;
      if (result.status === "wrong_code") setMessage({ tone: "error", text: copy.wrongCode(result.attemptsLeft) });
      else if (result.status === "rate_limited") setMessage({ tone: "error", text: copy.rateLimited });
      else if (result.status === "closed") setMessage({ tone: "error", text: opensLater ? copy.notOpen(dateTimeLabel(locale, state.startsAt)) : copy.ended });
      else {
        setCode("");
        setMessage({ tone: "ok", text: result.status === "checked_in" ? copy.checkedIn(result.brandName) : copy.already(result.brandName) });
        if (result.status === "checked_in") { setBurst({ key: Date.now(), label: result.brandName }); showEarned(result.reward, submitRef.current); }
        // The answer says which booth is stamped: the board shows it now, and the state read only confirms it later.
        const stampedAt = new Date().toISOString();
        setState(current => ({ ...current, entered: result.entered || current.entered, booths: current.booths.map(booth => booth.position === result.position && !booth.checkedAt ? { ...booth, checkedAt: stampedAt } : booth) }));
        setStateRead(true);
        void refresh().catch(() => undefined);
      }
    } catch (error) {
      // A QR that did not go through can be scanned again.
      forgetHandledCode(state.slug, value);
      setMessage({ tone: "error", text: isSlow(error) ? copy.slow : copy.failed });
    }
    finally {
      locked.current = false; setBusy(false);
      trackCheckIn(state.slug, method, outcome);
    }
  }, [copy, endpoint, getAccessToken, locale, opensLater, refresh, showEarned, state.slug, state.startsAt]);

  const onShared = useCallback(async () => {
    try {
      await withinTimeout(async signal => {
        const token = await getAccessToken();
        if (!token) return;
        const response = await fetch(`${endpoint}/share`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, signal });
        if (response.ok) showEarned(popupStampShareSchema.parse(await response.json()).reward, document.querySelector<HTMLElement>("[data-share-action]"));
      });
    } catch { /* the share itself already happened */ }
  }, [endpoint, getAccessToken, showEarned]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    void refresh().catch(() => undefined).finally(() => setStateRead(true));
  }, [ready, authenticated, refresh]);

  // Opening and closing happen while the page is open at the booth.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // A booth QR (or a login that started from one) lands here with ?code=: check in once, then drop the code from the address.
  useEffect(() => {
    const value = pendingCode.current;
    if (!ready || !value) return;
    if (!authenticated) {
      if (!reportedGuestQr.current && !wasHandledCode(state.slug, value)) {
        reportedGuestQr.current = true;
        trackCheckIn(state.slug, "qr", "login_required");
      }
      return;
    }
    pendingCode.current = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("code");
    window.history.replaceState(window.history.state, "", url);
    // Back/forward brings the first address (with its ?code=) back from the router's cache: that code was already sent once.
    if (wasHandledCode(state.slug, value)) return;
    rememberHandledCode(state.slug, value);
    document.getElementById("stamps")?.scrollIntoView({ block: "start" });
    void checkIn(value, "qr");
  }, [ready, authenticated, checkIn, state.slug]);

  const onScan = useCallback((value: string) => { setScanning(false); setCode(value); void checkIn(value, "qr"); }, [checkIn]);
  const decode = useCallback((value: string, origin: string) => popupStampCodeFromQr(value, origin, state.slug), [state.slug]);
  const tree = useMemo(() => {
    const order = TREE_PATH[state.slug];
    return order ? order.map(key => state.booths.find(booth => booth.brandKey === key)).filter((booth): booth is PopupStampBooth => Boolean(booth)) : state.booths;
  }, [state.booths, state.slug]);
  const codeValid = POPUP_STAMP_CODE_PATTERN.test(code);
  const complete = total > 0 && stamped === total;
  const guest = ready && !authenticated;
  const stampsLoading = ready && authenticated && !stateRead;
  const open = !opensLater && !ended;
  const poster = POSTER_TYPE[state.slug] === true;
  const venueTop = korean ? state.venue.ko : state.venue.en, venueBottom = korean ? state.venue.en : state.venue.ko;

  return <article className={styles.page}>
    <header className={styles.hero} data-figma-node="8:1392 3:8">
      <div className={styles.stage} aria-hidden="true">
        {poster && <picture>
          <source media="(width >= 64rem)" srcSet={`${ART}/hero-snow-wide-v1.svg`} />
          <img className={styles.snow} src={`${ART}/hero-snow-narrow-v1.svg`} alt="" />
        </picture>}
        {poster && <picture>
          <source media="(width >= 64rem)" srcSet={`${ART}/hero-globe-wide-v1.webp`} width={1200} height={872} />
          <img className={styles.globe} src={`${ART}/hero-globe-narrow-v1.webp`} alt="" width={780} height={567} fetchPriority="high" />
        </picture>}
      </div>
      <div className={styles.title} data-figma-node="8:2024 3:302" data-source-text=""><FanHeading as="h1" variant="campaign">
        {poster ? <>
          <span className={styles.srOnly}>{state.title}</span>
          <img className={styles.holiday} src={`${ART}/title-holiday-v1.svg`} alt="" aria-hidden="true" width={279} height={42} />
          <img className={styles.popup} src={`${ART}/title-popup-v1.svg`} alt="" aria-hidden="true" width={486} height={89} />
          <img className={styles.with} src={`${ART}/title-with-v1.svg`} alt="" aria-hidden="true" width={150} height={43} />
        </> : state.title}
      </FanHeading></div>
      <div className={styles.facts} data-figma-node="3:308">
        <p className={styles.when}>
          <span className={poster ? styles.srOnly : undefined}>{dayLabel(locale, state.startsAt)} – {dayLabel(locale, state.endsAt)} · {state.hours}</span>
          {poster && <>
            <img className={styles.dates} src={`${ART}/title-dates-v1.svg`} alt="" aria-hidden="true" width={379} height={37} />
            <img className={styles.hours} src={`${ART}/title-hours-v1.svg`} alt="" aria-hidden="true" width={132} height={19} />
          </>}
        </p>
        <div className={styles.addressRow} data-figma-node="8:2034 3:311"><FanAction variant="text" className={styles.address} onClick={() => setMapSheet(true)} ariaLabel={`${tc.addressSheet}: ${venueTop}`}>
          <FanText role="item" className={styles.addressTop}>{venueTop.split(", ").map((part, index, parts) => <Fragment key={part}>{index > 0 && " "}<span className={styles.keepTogether}>{index < parts.length - 1 ? `${part},` : part}</span></Fragment>)}</FanText>
          <FanText role="meta" className={styles.addressBottom} data-source-text="">{venueBottom}</FanText>
          <FanIcon icon={MapPin} size={20} className={styles.addressPin} />
        </FanAction></div>
        <div className={styles.gift} data-figma-node="21:2594 22:2584">
          <FanText as="p" role="item" className={styles.giftLine}>{tc.gift(total, state.prizes.length, winners)}</FanText>
          <div className={styles.giftRow}>
            <ul className={styles.thumbs}>
              {state.prizes.filter(prize => prize.imageUrl).map(prize => <li key={prize.position} data-row><img src={prize.imageUrl!} alt="" width={48} height={60} /></li>)}
            </ul>
            <FanAction variant="neutral" className={styles.collect} onClick={() => document.getElementById("stamps")?.scrollIntoView({ behavior: "smooth", block: "start" })}>{tc.collect}</FanAction>
          </div>
        </div>
      </div>
    </header>

    <div className={styles.body}>
      <section className={styles.section} aria-labelledby="popup-prizes" data-figma-node="8:2038 3:316">
        <SectionHead id="popup-prizes" title={tc.prizes} meta={tc.totalWinners(winners)} />
        <FanScrollRow locale={locale} label={tc.prizes} className={styles.prizeRow}>
          {state.prizes.map(prize => <PrizeCard key={prize.position} prize={prize} brandName={state.booths.find(booth => booth.brandKey === prize.brandKey)?.brandName ?? prize.brandKey} copy={copy} />)}
        </FanScrollRow>
      </section>

      <div className={styles.tourRow} data-figma-node="8:2083">
        <section className={styles.section} id="stamps" aria-labelledby="popup-stamps" data-figma-node="21:2584 22:2599">
          <SectionHead id="popup-stamps" title={tc.tour} meta={<span className={styles.progress}>{stampsLoading ? "–" : <FanNumber value={stamped} size="xl" locale={locale} />}/{total}</span>} />
          <FanSurface as="div" className={styles.board} data-figma-node="8:2084 3:362" data-floating-dm-avoid="" aria-busy={stampsLoading || undefined} data-stamps-loading={stampsLoading || undefined}>
            <TreeMap booths={tree} complete={complete} copy={tc} total={total} />
            <div className={styles.actions}>
              {complete
                ? <FanActionStatus leadingIcon={<FanIcon icon={Check} size={16} />}>{copy.entered}</FanActionStatus>
                : <form className={styles.checkIn} data-guest={guest || undefined} data-figma-node="8:2126 3:427" onSubmit={event => { event.preventDefault(); if (codeValid) void checkIn(code, "code"); }}>
                    {!guest && <div className={styles.codeRow}>
                      <CodeBoxes value={code} onChange={setCode} label={copy.code} disabled={!open || !ready} invalid={message?.tone === "error"} />
                      <FanAction type="button" className={styles.scan} leadingIcon={<FanIcon icon={Camera} size={20} />} disabled={!open || busy} onClick={() => setScanning(true)}>{copy.scan}</FanAction>
                    </div>}
                    <div ref={submitRef} className={styles.submit}>
                      <FanAction variant="primary" fullWidth {...(guest ? { href: loginHref } : { type: "submit" as const, disabled: !open || !codeValid, loading: busy })}>{guest ? copy.login : copy.submit}</FanAction>
                    </div>
                  </form>}
              {!open && !complete && <FanText role="meta" as="p">{opensLater ? copy.notOpen(dateTimeLabel(locale, state.startsAt)) : copy.ended}</FanText>}
              <p role="status" className={message?.tone === "error" ? styles.error : styles.status}><FanText role="meta">{message?.text ?? (stampsLoading ? copy.loading : null)}</FanText></p>
            </div>
          </FanSurface>
        </section>

        <div className={styles.sideColumn}>
          <section className={styles.section} aria-labelledby="popup-how" data-figma-node="8:2162 5:272">
            <SectionHead id="popup-how" title={tc.howTo} />
            <FanSurface as="div" className={styles.listCard}><ol className={styles.steps}>
              {tc.steps.map((step, index) => <li key={step} data-row><FanText role="label" className={styles.stepLabel}>STEP {index + 1}</FanText><FanText role="body">{step}</FanText></li>)}
              <li data-row data-result=""><FanText role="label" className={styles.stepLabel}>{stampDate(`${state.announceOn}T12:00:00+09:00`)} {new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: seoul }).format(new Date(`${state.announceOn}T12:00:00+09:00`)).toUpperCase()}</FanText>
                <FanText role="body">{state.noticeSlug ? <Link href={`/notices/${state.noticeSlug}?locale=${locale}` as Route}>{tc.result}</Link> : tc.result}</FanText></li>
            </ol></FanSurface>
          </section>

          <section className={styles.section} aria-labelledby="popup-brands" data-figma-node="8:2189 5:293">
            <SectionHead id="popup-brands" title={tc.brands} meta={total} />
            <FanSurface as="div" className={styles.listCard}><ul className={styles.brands}>
              {tree.map(booth => <li key={booth.position} data-row data-outbound-placement="content" data-outbound-kind="website">
                {booth.logoUrl ? <img className={styles.brandLogo} src={booth.logoUrl} alt={booth.brandName} height={24} /> : <FanText role="item">{booth.brandName}</FanText>}
                <span className={styles.brandActions}>
                  {booth.pageSlug && <FanAction variant="neutral" size="sm" href={`/${booth.pageSlug}?locale=${locale}`}>{copy.page}</FanAction>}
                  {booth.brandUrl && <FanAction variant="neutral" size="sm" href={booth.brandUrl} external trailingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{copy.brand}</FanAction>}
                </span>
              </li>)}
            </ul></FanSurface>
          </section>
        </div>
      </div>

      {host?.brandUrl && <AdBand booth={host} prizes={state.prizes.filter(prize => prize.brandKey === host.brandKey && prize.imageUrl)} copy={tc} />}

      {state.noticeSlug && <section className={styles.comments} data-figma-node="17:2661 17:2606">
        <HomeNoticeParticipation slug={state.noticeSlug} title={state.title} locale={locale} returnPath={`${path}?locale=${locale}`} commentCount
          onReward={(reward, origin) => showEarned(reward, origin)} onShared={() => void onShared()} />
      </section>}

      <section className={styles.terms} data-figma-node="8:2249 5:362">
        <FanDisclosure label={copy.terms}>
          <ul className={styles.termLines}>{copy.termLines(hours, announceDate).map(line => <li key={line} data-row><FanText role="meta">{line}</FanText></li>)}</ul>
        </FanDisclosure>
        <FanDisclosure label={tc.termsOfUse}>
          <p className={styles.termLines}><FanText role="meta">{tc.termsOfUseLine}</FanText> <Link href={`/terms?locale=${locale}` as Route}>{tc.termsLink}</Link></p>
        </FanDisclosure>
      </section>
    </div>

    <FanDialog open={scanning} onOpenChange={setScanning} title={copy.scan} closeLabel={copy.close} className={styles.overlay} responsive>
      {scanning && <ParticipationScanner locale={locale} onScan={onScan} decode={decode} hint={copy.scanHint} />}
    </FanDialog>
    <MapSheet open={mapSheet} onOpenChange={setMapSheet} venue={state.venue} locale={locale} copy={tc} closeLabel={copy.close} />
    <StampBurst burst={burst} onDone={() => setBurst(null)} />
    {earned && <EarnedPop key={earned.key} earned={earned} locale={locale} onDone={clearEarned} />}
  </article>;
}

/** Four boxes over one real input: typing, paste and the on-screen keyboard all go to the input; the boxes show it (Figma 8:2127). */
function CodeBoxes({ value, onChange, label, disabled, invalid }: { value: string; onChange: (value: string) => void; label: string; disabled: boolean; invalid: boolean }) {
  return <label className={styles.codeBoxes} data-invalid={invalid || undefined}>
    <span className={styles.srOnly}>{label}</span>
    <input value={value} onChange={event => onChange(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
      autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={4} inputMode="text" disabled={disabled} aria-invalid={invalid || undefined} />
    {[0, 1, 2, 3].map(index => <FanText role="item" key={index} aria-hidden="true" className={styles.codeBox} data-filled={value[index] ? "" : undefined} data-caret={index === Math.min(value.length, 3) ? "" : undefined}>{value[index] ?? ""}</FanText>)}
  </label>;
}

/** The tree board: dotted road behind five seals and the lucky-draw star (tokens.md 'R3 트리 배치', 390 map coordinates). */
const SEGMENTS = ["M 50 350 C 85 370 120 370 155 350", "M 155 350 C 190 330 225 330 260 350", "M 260 350 C 318 324 302 212 225 196", "M 225 196 C 180 186 130 208 85 196", "M 85 196 C 12 180 50 78 155 48"];
function TreeMap({ booths, complete, copy, total }: { booths: PopupStampBooth[]; complete: boolean; copy: PopupTourCopy; total: number }) {
  const walked = (index: number) => index === SEGMENTS.length - 1 ? complete : Boolean(booths[index]?.checkedAt && booths[index + 1]?.checkedAt);
  return <div className={styles.map} data-figma-node="8:2090 3:368">
    <svg className={styles.road} viewBox="0 0 310 450" preserveAspectRatio="none" aria-hidden="true">
      {SEGMENTS.map((d, index) => <path key={d} d={d} data-walked={walked(index) || undefined} vectorEffect="non-scaling-stroke" />)}
    </svg>
    <div className={styles.goal} data-done={complete || undefined}>
      <img src={complete ? `${ART}/goal-done-v1.svg` : `${ART}/goal-locked-v1.svg`} alt="" width={96} height={96} />
      <FanText role="label">{complete ? copy.goalDone : copy.goalLocked(total)}</FanText>
    </div>
    <ol className={styles.slots}>
      {booths.slice(0, 5).map((booth, index) => <li key={booth.position} data-row className={styles.slot} data-slot={index} data-stamped={booth.checkedAt ? "" : undefined}>
        <span className={styles.seal}>
          {booth.checkedAt && <img className={styles.sealInk} src={`${ART}/stamp-seal-v1.svg`} alt="" width={76} height={76} />}
          {booth.logoUrl ? <img className={styles.sealLogo} src={booth.logoUrl} alt="" height={18} /> : <FanText role="label" className={styles.sealName}>{booth.brandName}</FanText>}
          {booth.checkedAt && <FanText role="label" className={styles.sealDate}>{stampDate(booth.checkedAt)}</FanText>}
        </span>
        <FanText role="label" className={styles.slotName}>{booth.brandName}</FanText>
        <FanText role="meta" className={styles.slotState}>{booth.checkedAt ? copy.stampedOn(stampDate(booth.checkedAt)) : copy.notStamped}</FanText>
      </li>)}
    </ol>
  </div>;
}

function PrizeCard({ prize, brandName, copy }: { prize: PopupStampPrize; brandName: string; copy: (typeof popupStampCopy)[AppLocale] }) {
  return <li data-row className={styles.prize}><figure className={styles.prizeFigure}>
    <div className={styles.prizeMedia}>
      {prize.imageUrl ? <img src={prize.imageUrl} alt={`${brandName} ${prize.itemName}`} width={800} height={1000} loading="eager" decoding="async" />
        : <FanText role="item" className={styles.wordmark}>{brandName}</FanText>}
    </div>
    <figcaption className={styles.prizeText}>
      <FanText role="label" className={styles.prizeBrand}>{brandName}</FanText>
      <FanText role="item" className={styles.prizeName}>{prize.itemName}</FanText>
      <FanText role="meta" className={styles.prizeCount}>{copy.winners(prize.quantity)}</FanText>
    </figcaption>
  </figure></li>;
}

/** The host brand's ad slot (Figma 8:2239 / 5:346): a wide band on PC with two product photos, one photo on the phone. */
function AdBand({ booth, prizes, copy }: { booth: PopupStampBooth; prizes: PopupStampPrize[]; copy: PopupTourCopy }) {
  return <FanSurface as="section" className={styles.ad} aria-label={`${copy.ad} ${booth.brandName}`} data-figma-node="8:2239 5:346" data-outbound-placement="content" data-outbound-kind="website">
    <div className={styles.adCopy}>
      <FanText role="label" className={styles.adMark}>{copy.ad}</FanText>
      {booth.logoUrl ? <img className={styles.adLogo} src={booth.logoUrl} alt={booth.brandName} height={36} /> : <FanText role="item">{booth.brandName}</FanText>}
      <FanText as="p" role="item" className={styles.adLine}>{prizes.map(prize => prize.itemName).join(" · ")}</FanText>
      <FanAction variant="neutral" size="sm" className={styles.adStore} href={booth.brandUrl!} external>{copy.officialStore}</FanAction>
    </div>
    <div className={styles.adPhotos}>
      {prizes.slice(0, 2).map(prize => <img key={prize.position} src={prize.imageUrl!} alt="" width={300} height={400} loading="lazy" />)}
    </div>
  </FanSurface>;
}

/** Address band → map apps (Figma 25:2602). Phones try the app first and fall back to its web page; English puts Google first. */
function MapSheet({ open, onOpenChange, venue, locale, copy, closeLabel }: { open: boolean; onOpenChange: (open: boolean) => void; venue: PopupStampState["venue"]; locale: AppLocale; copy: PopupTourCopy; closeLabel: string }) {
  const apps = [
    { key: "naver", label: copy.naverMap, web: naverSearch(venue.ko), app: `nmap://search?query=${encodeURIComponent(venue.ko)}&appname=io.kyaa` },
    { key: "kakao", label: copy.kakaoMap, web: kakaoSearch(venue.ko), app: `kakaomap://search?q=${encodeURIComponent(venue.ko)}` },
    { key: "google", label: copy.googleMap, web: googleSearch(locale === "ko" ? venue.ko : venue.en), app: null },
  ];
  if (locale !== "ko") apps.unshift(apps.pop()!);
  const tryApp = (event: React.MouseEvent<HTMLAnchorElement>, app: string | null) => {
    if (!app || !window.matchMedia("(pointer: coarse)").matches) return;
    event.preventDefault();
    const web = event.currentTarget.href;
    const fallback = window.setTimeout(() => { if (!document.hidden) window.location.assign(web); }, 900);
    document.addEventListener("visibilitychange", () => window.clearTimeout(fallback), { once: true });
    window.location.href = app;
  };
  const copyAddress = async () => {
    try { await navigator.clipboard.writeText(locale === "ko" ? venue.ko : venue.en); showFanToast({ title: copy.copied, tone: "success" }); }
    catch { showFanToast({ title: copy.copyFailed, tone: "error" }); }
  };
  return <FanDialog open={open} onOpenChange={onOpenChange} title={copy.addressSheet} closeLabel={closeLabel} className={styles.overlay} responsive>
    <div className={styles.mapSheet} data-figma-node="25:2602">
      <p className={styles.mapAddress}><FanText role="item" as="strong">{venue.ko}</FanText><FanText role="meta">{venue.en}</FanText></p>
      <ul className={styles.mapApps} data-outbound-placement="content" data-outbound-kind="external">
        {apps.map(item => <li key={item.key} data-row><a href={item.web} target="_blank" rel="noopener noreferrer" onClick={event => tryApp(event, item.app)}>
          <FanIcon icon={MapPin} size={20} /><FanText role="item">{item.label}</FanText><FanIcon icon={ArrowUpRight} size={16} />
        </a></li>)}
      </ul>
      <FanAction variant="neutral" fullWidth leadingIcon={<FanIcon icon={Copy} size={16} />} onClick={() => void copyAddress()}>{copy.copyAddress}</FanAction>
    </div>
  </FanDialog>;
}

/** +100P after a stamp, a like, a comment or a share: the coin pill pops in and coins fly to it from the button (same as the ad reward). */
function EarnedPop({ earned, locale, onDone }: { earned: Earned; locale: AppLocale; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(onDone, 2600);
    const pill = ref.current;
    if (pill && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const box = earned.origin?.getBoundingClientRect();
      void import("@/features/home/ui/ad-reward-motion").then(motion => {
        // The ad-reward module is held, so it stays as it is: its anchor is typed as a link but only measured and searched for the badge.
        const showReward = motion.showReward as (origin: { x: number; y: number } | null, anchor: HTMLElement) => Promise<void>;
        return showReward(box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null, pill);
      }).catch(() => undefined);
    }
    return () => window.clearTimeout(timer);
  }, [earned, onDone]);
  const label = formatMileage(earned.reward.points, locale, "always");
  return <div ref={ref} className={styles.earned} role="status">
    <FanRewardPop trigger={earned.key} kind="reward"><EarnBadge variant="inline" locale={locale} points={earned.reward.points} pointLabel={label} /></FanRewardPop>
  </div>;
}
