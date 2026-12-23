"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FanAction, FanActionStatus } from "@/components/fan-ui/fan-action";
import { FanHeading, FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanCellGauge } from "@/components/fan-ui/fan-cell-gauge";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { FanDisclosure } from "@/components/fan-ui/fan-collapsible";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ArrowUpRight, Camera, Check, Heart, MapPin } from "@/components/fan-ui/fan-icons";
import { fanLoginHref } from "@/components/login-href";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { ParticipationScanner } from "@/features/connect/kyaa-wave-participation-scanner";
import { HomeNoticeParticipation } from "@/features/home/ui/home-notice-participation";
import type { AppLocale } from "@/i18n/locales";
import { POPUP_STAMP_CODE_PATTERN, popupStampCheckInSchema, popupStampCodeFromQr, popupStampPath, popupStampStateSchema, type PopupStampPrize, type PopupStampState } from "../domain/popup-stamp";
import { popupStampCopy } from "./copy";
import { StampBurst } from "./stamp-burst";
import styles from "./popup-stamp.module.css";

const seoul = "Asia/Seoul";
const BOOTH_LETTERS = "ABCDEFGHIJKLMNOPQRST";

function dayLabel(locale: AppLocale, value: string) {
  return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", weekday: "short", timeZone: seoul }).format(new Date(value));
}
function dateTimeLabel(locale: AppLocale, value: string) {
  return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: seoul }).format(new Date(value));
}

type Message = { tone: "ok" | "error"; text: string };

export function PopupStampPage({ initial, locale, initialCode }: { initial: PopupStampState; locale: AppLocale; initialCode: string | null }) {
  const auth = useByUsAuth();
  return <Tour key={auth.user?.id ?? "guest"} initial={initial} locale={locale} initialCode={initialCode} auth={auth} />;
}

function Tour({ initial, locale, initialCode, auth }: { initial: PopupStampState; locale: AppLocale; initialCode: string | null; auth: ReturnType<typeof useByUsAuth> }) {
  const copy = popupStampCopy[locale];
  const { ready, authenticated, getAccessToken } = auth;
  const [state, setState] = useState(initial);
  const [code, setCode] = useState(initialCode ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [scanning, setScanning] = useState(false);
  const [burst, setBurst] = useState<{ key: number; label: string } | null>(null);
  const pendingCode = useRef(initialCode);
  const [now, setNow] = useState(() => Date.now());
  const locked = useRef(false);
  const path = popupStampPath(state.slug);
  const endpoint = `/api/events/popup/${state.slug}`;
  const loginHref = fanLoginHref(locale, `${path}?locale=${locale}${initialCode ? `&code=${initialCode}` : ""}`);
  const stamped = state.booths.filter(booth => booth.checkedAt).length;
  const total = state.booths.length;
  const opensLater = now < Date.parse(state.startsAt), ended = now >= Date.parse(state.endsAt);
  const announceDate = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", weekday: "short", timeZone: seoul }).format(new Date(`${state.announceOn}T12:00:00+09:00`));
  const hours = `${dayLabel(locale, state.startsAt)} – ${dayLabel(locale, state.endsAt)} ${state.hours}`;

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` } });
    if (response.ok) setState(popupStampStateSchema.parse(await response.json()));
  }, [endpoint, getAccessToken]);

  const checkIn = useCallback(async (value: string, method: "code" | "qr") => {
    if (locked.current) return;
    locked.current = true; setBusy(true); setMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw Error();
      const response = await fetch(`${endpoint}/check-in`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ code: value, method }) });
      if (!response.ok) throw Error();
      const result = popupStampCheckInSchema.parse(await response.json());
      if (result.status === "wrong_code") setMessage({ tone: "error", text: copy.wrongCode(result.attemptsLeft) });
      else if (result.status === "rate_limited") setMessage({ tone: "error", text: copy.rateLimited });
      else if (result.status === "closed") setMessage({ tone: "error", text: opensLater ? copy.notOpen(dateTimeLabel(locale, state.startsAt)) : copy.ended });
      else {
        setCode("");
        setMessage({ tone: "ok", text: result.status === "checked_in" ? copy.checkedIn(result.brandName) : copy.already(result.brandName) });
        if (result.status === "checked_in") setBurst({ key: Date.now(), label: result.brandName });
        await refresh();
      }
    } catch { setMessage({ tone: "error", text: copy.failed }); }
    finally { locked.current = false; setBusy(false); }
  }, [copy, endpoint, getAccessToken, locale, opensLater, refresh, state.startsAt]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    void refresh().catch(() => undefined);
  }, [ready, authenticated, refresh]);

  // Opening and closing happen while the page is open at the booth.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // A booth QR (or a login that started from one) lands here with ?code=: check in once, then drop the code from the address.
  useEffect(() => {
    const value = pendingCode.current;
    if (!ready || !authenticated || !value) return;
    pendingCode.current = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("code");
    window.history.replaceState(window.history.state, "", url);
    [...document.querySelectorAll<HTMLElement>("[data-stamp-panel]")].find(node => node.offsetParent !== null)?.scrollIntoView({ block: "center" });
    void checkIn(value, "qr");
  }, [ready, authenticated, checkIn]);

  const onScan = useCallback((value: string) => { setScanning(false); setCode(value); void checkIn(value, "qr"); }, [checkIn]);
  const decode = useCallback((value: string, origin: string) => popupStampCodeFromQr(value, origin, state.slug), [state.slug]);
  const brands = useMemo(() => state.booths.map(booth => ({ booth, prizes: state.prizes.filter(prize => prize.brandKey === booth.brandKey) })).filter(group => group.prizes.length > 0), [state]);
  const codeValid = POPUP_STAMP_CODE_PATTERN.test(code);
  const complete = total > 0 && stamped === total;
  const guest = ready && !authenticated;
  const open = !opensLater && !ended;

  const panel = <div className={styles.stampPanel} data-stamp-panel="">
        <FanCellGauge icon="/images/stamps/ink-v1/attendance.webp" text={`${stamped} / ${total}`} label={copy.stamps} cells={total} filled={stamped} />
        {complete
          ? <FanActionStatus leadingIcon={<FanIcon icon={Check} size={16} />}>{copy.entered}</FanActionStatus>
          : <form className={styles.checkIn} data-guest={guest || undefined} onSubmit={event => { event.preventDefault(); if (codeValid) void checkIn(code, "code"); }}>
              {!guest && <label className={styles.codeField}>
                <span className={styles.srOnly}>{copy.code}</span>
                <input value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
                  placeholder={copy.codePlaceholder} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={4}
                  disabled={!open || !ready} aria-invalid={message?.tone === "error" || undefined} />
              </label>}
              <FanAction variant="primary" fullWidth={guest} {...(guest ? { href: loginHref } : { type: "submit" as const, disabled: !open || !codeValid, loading: busy })}>{guest ? copy.login : copy.submit}</FanAction>
              {!guest && <FanAction type="button" leadingIcon={<FanIcon icon={Camera} size={16} />} disabled={!open || busy} onClick={() => setScanning(true)}>{copy.scan}</FanAction>}
            </form>}
        {!open && !complete && <FanText role="meta" as="p">{opensLater ? copy.notOpen(dateTimeLabel(locale, state.startsAt)) : copy.ended}</FanText>}
        <p role="status" className={message?.tone === "error" ? styles.error : styles.status}>{message?.text}</p>
      </div>;

  return <article className={styles.page}>
    <header className={styles.hero}>
      {state.posterUrl && <img className={styles.poster} src={state.posterUrl} alt={state.title} width={1400} height={1980} fetchPriority="high" />}
      <div className={styles.heroBody}>
        <FanHeading as="h1">{state.title.split(" ").map((word, index) => <span key={index}>{index > 0 && " "}<span className={styles.word}>{word}</span></span>)}</FanHeading>
        <dl className={styles.facts}>
          <div><dt className={styles.srOnly}>{copy.stamps}</dt><dd><FanText role="body">{dayLabel(locale, state.startsAt)} – {dayLabel(locale, state.endsAt)}</FanText></dd></div>
          <div><dt className={styles.srOnly}>{copy.terms}</dt><dd><FanText role="body">{state.hours}</FanText></dd></div>
          <div><dt className={styles.srOnly}>{copy.map}</dt><dd className={styles.venue} data-outbound-placement="content" data-outbound-kind="external">
            <FanText role="body">{locale === "ko" ? state.venue.ko : state.venue.en}</FanText>
            <FanAction variant="text" size="sm" href={`https://map.naver.com/p/search/${encodeURIComponent(state.venue.ko)}`} external leadingIcon={<FanIcon icon={MapPin} size={16} />}>{copy.map}</FanAction>
          </dd></div>
        </dl>
        {state.hostPageSlug && <div className={styles.heroActions}><FanAction href={`/${state.hostPageSlug}?locale=${locale}`} size="sm">{copy.fanpage}</FanAction></div>}
        <div className={styles.panelBeside}>{panel}</div>
      </div>
    </header>

    <section className={styles.section} aria-labelledby="popup-prizes">
      <FanSectionHeader id="popup-prizes" title={copy.prizes} />
      <FanScrollRow locale={locale} label={copy.prizes} className={styles.prizeRow}>
        {brands.map(({ booth, prizes }) => <PrizeCard key={booth.brandKey} brandName={booth.brandName} prizes={prizes} copy={copy} />)}
      </FanScrollRow>
    </section>

    <section className={styles.section} id="stamps" aria-labelledby="popup-stamps">
      <FanSectionHeader id="popup-stamps" title={copy.stamps} />
      <div className={styles.panelBelow}>{panel}</div>
      <FanSurface appearance="list" as="div">
        <ol className={styles.booths}>
          {state.booths.map(booth => <li key={booth.position} data-row className={styles.booth} data-stamped={booth.checkedAt ? "true" : undefined} data-outbound-placement="content" data-outbound-kind="website">
            <span className={styles.mark} aria-hidden="true">{booth.checkedAt ? <img data-art="stamp" src="/images/stamps/ink-v1/attendance.webp" alt="" width={44} height={44} /> : <FanText role="label">{BOOTH_LETTERS[booth.position - 1]}</FanText>}</span>
            <div className={styles.boothName}>
              {booth.logoUrl ? <img className={styles.logo} src={booth.logoUrl} alt={booth.brandName} height={20} /> : <FanText role="item">{booth.brandName}</FanText>}
              <FanText role="meta">{booth.checkedAt ? `${copy.stamped} · ${dateTimeLabel(locale, booth.checkedAt)}` : copy.waiting}</FanText>
            </div>
            {(booth.pageSlug || booth.brandUrl) && <div className={styles.boothActions}>
              {booth.pageSlug && <FanAction variant="text" size="sm" href={`/${booth.pageSlug}?locale=${locale}`} leadingIcon={<FanIcon icon={Heart} size={16} />}>{copy.page}</FanAction>}
              {booth.brandUrl && <FanAction variant="text" size="sm" href={booth.brandUrl} external leadingIcon={<FanIcon icon={ArrowUpRight} size={16} />}>{copy.brand}</FanAction>}
            </div>}
          </li>)}
        </ol>
      </FanSurface>
    </section>

    <section className={styles.section} aria-labelledby="popup-announce">
      <FanSectionHeader id="popup-announce" title={copy.announce} action={state.noticeSlug ? { label: copy.notice, href: `/notices/${state.noticeSlug}?locale=${locale}` } : undefined} />
      <FanText role="body" as="p">{copy.announceLine(announceDate)}</FanText>
    </section>

    <section className={styles.section}>
      <FanDisclosure label={copy.terms}>
        <ul className={styles.terms}>{copy.termLines(hours, announceDate).map(line => <li key={line} data-row><FanText role="meta">{line}</FanText></li>)}</ul>
      </FanDisclosure>
    </section>

    {state.noticeSlug && <HomeNoticeParticipation slug={state.noticeSlug} title={state.title} locale={locale} returnPath={`${path}?locale=${locale}`} />}

    <FanDialog open={scanning} onOpenChange={setScanning} title={copy.scan} closeLabel={copy.close} responsive>
      {scanning && <ParticipationScanner locale={locale} onScan={onScan} decode={decode} hint={copy.scanHint} />}
    </FanDialog>
    <StampBurst burst={burst} onDone={() => setBurst(null)} />
  </article>;
}

function PrizeCard({ brandName, prizes, copy }: { brandName: string; prizes: PopupStampPrize[]; copy: (typeof popupStampCopy)[AppLocale] }) {
  const image = prizes.find(prize => prize.imageUrl)?.imageUrl;
  return <li data-row className={styles.prize}><figure className={styles.prizeFigure}>
    <div className={styles.prizeMedia}>
      {image ? <img src={image} alt={`${brandName} ${prizes.map(prize => prize.itemName).join(", ")}`} width={960} height={1200} loading="eager" decoding="async" />
        : <FanText role="item" className={styles.wordmark}>{brandName}</FanText>}
    </div>
    <figcaption className={styles.prizeText}>
      <FanText role="label">{brandName}</FanText>
      {prizes.map(prize => <span key={prize.position} className={styles.prizeLine}>
        <FanText role="item">{prize.itemName}</FanText>
        <FanText role="meta">{copy.winners(prize.quantity)}</FanText>
      </span>)}
    </figcaption>
  </figure></li>;
}
