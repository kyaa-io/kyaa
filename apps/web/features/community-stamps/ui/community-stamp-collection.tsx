"use client";

import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanText } from "@/components/fan-ui/fan-text";
import { stampTierExcludedText, stampTierTotalText } from "./stamp-tier-copy";
import { FanAvatarRail, type FanAvatarRailItem } from "@/components/fan-ui/fan-avatar-rail";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { passportBookText } from "@/features/passport/ui/passport-book-copy";
import { messages as shareMessages } from "@/i18n/catalogs/features__community-stamps__ui__share-passport";
import { messages as localizedMessages } from "@/i18n/catalogs/features__community-stamps__ui__community-stamp-collection";
import { translate, additionalLocales, mongolianOrEnglish } from "@/i18n/messages";
import type { AppLocale } from "@/i18n/locales";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { boardHref } from "@/features/fanpage/domain/board-navigation";

import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { Check, CircleAlert, Clock, Copy, RotateCcw, X } from "lucide-react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useEffect, useRef, useState } from "react";
import { useDukjil } from "@/features/dukjil/ui/dukjil-provider";
import { notifyFanActivityUpdated } from "@/components/fan-ui/fan-activity-updates";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { inviteRedeemFailure } from "@/features/groups/ui/group-referral-copy";
import { AVAILABLE_COMMUNITY_STAMPS, COMMUNITY_STAMPS, communityStampLabel, communityAwardResultSchema, communityInviteRedemptionResultSchema, communityInviteSchema, type CommunityStamp, type CommunityStampKind } from "../domain/community-stamps";
import { CommunityStampArtwork } from "./community-stamp-artwork";
import { SharePassport } from "./share-passport";
import { communityStampAction, useCommunityStamps } from "./use-community-stamps";
import styles from "./community-stamps.module.css";

type Locale = AppLocale;
/** Stamps the policy gives beyond the original five, each with the place it is earned from MY (no creator chosen yet, so creator actions lead to the creator list). `rule` is the catalog rule that must exist. */
const MORE_STAMPS: readonly { kind: CommunityStampKind; rule: string; href: string }[] = [
  { kind: "post", rule: "post", href: "/celebrities" },
  { kind: "reaction", rule: "reaction", href: "/celebrities" },
  { kind: "quiz", rule: "quiz", href: "/celebrities" },
  { kind: "live_reserve", rule: "live_reserve", href: "/live" },
  { kind: "live_attend", rule: "live_attend", href: "/live" },
  { kind: "survey", rule: "survey", href: "/live" },
  { kind: "mission", rule: "mission", href: "/live" },
  { kind: "event_checkin", rule: "event_checkin", href: "/celebrities" },
  { kind: "event_review", rule: "event_review", href: "/celebrities" },
  { kind: "proof", rule: "proof", href: "/celebrities" },
  { kind: "steady_checkin", rule: "checkin", href: "/my/wallet?view=attendance" },
];
type Resource = ReturnType<typeof useCommunityStamps>;
function errorCopy(error: unknown, locale: Locale) {
  const code = error instanceof Error ? error.message : "";
  if (code === "COMMUNITY_STAMP_INVITE_INELIGIBLE") return inviteRedeemFailure(locale, code);
  const messages: Record<string, Record<AppLocale, string>> = {
    COMMUNITY_STAMP_SELF_INVITE: { ko: "내 코드는 입력할 수 없어요.", get mn() { return mongolianOrEnglish(this.en, (translationLocale) => (localizedMessages.m4ea3e8203ad1[translationLocale])); }, en: "You can’t use your own code." ,
  ...additionalLocales((translationLocale) => (localizedMessages.m4ea3e8203ad1[translationLocale]))
},
    COMMUNITY_STAMP_ALREADY_REDEEMED: { ko: "이미 친구 코드를 인증했어요.", get mn() { return mongolianOrEnglish(this.en, (translationLocale) => (localizedMessages.m991e1d0428af[translationLocale])); }, en: "You’ve already used a friend’s code." ,
  ...additionalLocales((translationLocale) => (localizedMessages.m991e1d0428af[translationLocale]))
},
    COMMUNITY_STAMP_NOT_FOUND: { ko: "코드 또는 최애 정보를 확인해 주세요.", get mn() { return mongolianOrEnglish(this.en, (translationLocale) => (localizedMessages.m14409b885cde[translationLocale])); }, en: "Check the code or creator and try again." ,
  ...additionalLocales((translationLocale) => (localizedMessages.m14409b885cde[translationLocale]))
},
    COMMUNITY_STAMP_WALLET_NOT_READY: { ko: "스탬프를 받을 준비 중이에요. 잠시 후 다시 시도해 주세요.", get mn() { return mongolianOrEnglish(this.en, (translationLocale) => (localizedMessages.mf7203cb5f875[translationLocale])); }, en: "Your Stamps are getting ready. Please try again shortly." ,
  ...additionalLocales((translationLocale) => (localizedMessages.mf7203cb5f875[translationLocale]))
},
    AUTHENTICATION_REQUIRED: { ko: "다시 로그인해 주세요.", get mn() { return mongolianOrEnglish(this.en, (translationLocale) => (localizedMessages.m2de144ed728f[translationLocale])); }, en: "Please log in again." ,
  ...additionalLocales((translationLocale) => (localizedMessages.m2de144ed728f[translationLocale]))
},
  };
  return (messages[code] ?? { ko: "완료하지 못했어요. 다시 시도해 주세요.", get mn() { return mongolianOrEnglish(this.en, (translationLocale) => (localizedMessages.mb811b50fbce4[translationLocale])); }, en: "Couldn’t complete this. Please try again." ,
  ...additionalLocales((translationLocale) => (localizedMessages.mb811b50fbce4[translationLocale]))
})[locale];
}
type CreatorImages = Readonly<Record<string, FanAvatarRailItem["image"]>>;
export function CommunityStampCollection({ locale, creator, resource, creatorNames, creatorImages }: { locale: Locale; creator?: string; resource: Resource; creatorNames?: Readonly<Record<string, string>>; creatorImages?: CreatorImages }) {
  const auth = usePrivy();
  if (!auth.ready || !auth.authenticated) return null;
  return <OwnerCollection key={`${auth.user?.id}:${creator ?? "all"}`} locale={locale} creator={creator} resource={resource} creatorNames={creatorNames} creatorImages={creatorImages} />;
}
function OwnerCollection({ locale, creator, resource, creatorNames, creatorImages }: { locale: Locale; creator?: string; resource: Resource; creatorNames?: Readonly<Record<string, string>>; creatorImages?: CreatorImages }) {
  const auth = usePrivy();
  const [selected, setSelected] = useState<{ stamp: CommunityStamp; from: "card" | "history" } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFocus, setHistoryFocus] = useState(0);
  const history = useRef<HTMLDivElement>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState<{ code: string; redeemed: boolean } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!historyFocus) return;
    history.current?.scrollIntoView({ block: "start" });
    history.current?.parentElement?.querySelector<HTMLElement>("[aria-controls=\"community-stamp-history\"]")?.focus();
  }, [historyFocus]);
  const stamps = resource.state.status === "ready" ? resource.state.data.stamps : [];
  const visible = stamps.filter(stamp => !creator || stamp.celebritySlug === creator).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const stampDate = (value: string) => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Seoul", year: "2-digit", month: "2-digit", day: "2-digit" }).format(new Date(value));
  // MY: one avatar per page, newest stamp first. Only the chosen page's earned stamps are laid out below the row.
  const pages = creator ? [] : Array.from(new Set(visible.map(stamp => stamp.celebritySlug ?? ""))).map(slug => ({ key: slug ? `c:${slug}` : "account", name: slug ? creatorNames?.[slug] ?? slug : "kyaa", image: slug ? { ...creatorImages?.[slug], slug } : { src: "/kyaa-app-icon-192.png" }, stamps: visible.filter(stamp => (stamp.celebritySlug ?? "") === slug) }));
  const page = pages.find(item => item.key === picked) ?? pages[0];
  // The records show every stamp; the ones the tier leaves out say so, and the list's number sits beside the tier's own number.
  const marks = resource.state.status === "ready" ? resource.state.data.tierMarks : undefined;
  const excluded = new Set(marks?.excludedIds);
  const tierTotal = (slug: string | undefined, records: readonly CommunityStamp[]) => {
    const counted = slug ? marks?.counted[slug] : undefined;
    return counted === undefined || counted === records.length ? null : <FanText as="p" role="meta" className={styles.tierTotal} data-stamp-tier-total>{stampTierTotalText(locale, records.length, counted)}</FanText>;
  };
  const title = locale === "ko" ? (creator ? "스탬프 모으기" : "스탬프 기록") : translate(locale, localizedMessages.m7a8ba5792eaa, "Collect Stamps");
  const creatorName = (stamp: CommunityStamp) => stamp.celebritySlug ? creatorNames?.[stamp.celebritySlug] ?? stamp.celebritySlug : "kyaa";
  const catalog = useDukjil()?.catalog;
  // MY lists the other stamps the active policy really gives (a rule in the catalog), after the original five; a creator's page keeps its own short list.
  const more = creator ? [] : MORE_STAMPS.filter(item => Boolean(catalog?.rules[item.rule]));
  const kinds: readonly CommunityStampKind[] = [...AVAILABLE_COMMUNITY_STAMPS.filter(kind => !creator || COMMUNITY_STAMPS[kind].scope === "creator"), ...more.map(item => item.kind)];
  const earned = (kind: CommunityStampKind) => visible.find(stamp => stamp.kind === kind);
  async function run(action: "welcome" | "invite-code" | "redeem-invite") {
    if (busy) return;
    setBusy(true); setMessage(""); setFailed(false);
    try {
      if (action === "invite-code") {
        const result = await communityStampAction(auth.getAccessToken, action, {}, value => communityInviteSchema.parse(value));
        if (alive.current) setInvite(result);
      } else if (action === "redeem-invite") {
        await communityStampAction(auth.getAccessToken, action, { code }, value => communityInviteRedemptionResultSchema.parse(value));
        if (alive.current) {
          setInvite(current => current ? { ...current, redeemed: true } : current);
          resource.retry(); notifyFanActivityUpdated(auth.user?.id);
        }
      } else {
        const result = await communityStampAction(auth.getAccessToken, action, {}, value => communityAwardResultSchema.parse(value));
        if (alive.current) {
          setMessage(result.awarded ? (locale === "ko" ? "새 스탬프가 기록됐어요." : translate(locale, localizedMessages.m065af5f17fbb, "Your new Stamp has been recorded.")) : (locale === "ko" ? "이미 받은 스탬프예요." : translate(locale, localizedMessages.m3c048733aea8, "You’ve already earned this Stamp.")));
          resource.retry(); notifyFanActivityUpdated(auth.user?.id);
        }
      }
    } catch (error) { if (alive.current) { setMessage(errorCopy(error, locale)); setFailed(true); } }
    finally { if (alive.current) setBusy(false); }
  }
  async function copyCode() {
    try { await navigator.clipboard.writeText(invite!.code); if (alive.current) { setFailed(false); setMessage(""); showFanToast({ title: locale === "ko" ? "초대코드를 복사했어요." : translate(locale, localizedMessages.m8e680bc0e71f, "Invite code copied."), tone: "success" }); } }
    catch { if (alive.current) { setFailed(true); setMessage(locale === "ko" ? "코드를 선택해서 복사해 주세요." : translate(locale, localizedMessages.mc314a8314602, "Select the code to copy it.")); } }
  }
  return <section className={styles.section} id="community-stamps" aria-labelledby="community-stamps-title">
    <div className={styles.heading}><h2 id="community-stamps-title">{title}</h2>{creator && visible.length > 0 && <FanSectionLink onClick={() => setHistoryOpen(open => !open)} expanded={historyOpen} controls="community-stamp-history">{passportBookText(locale, "communityHistory")}</FanSectionLink>}</div>
    {resource.state.status === "loading" ? <FanSkeletonRows rows={3} variant="entity" ariaLabel={locale === "ko" ? "스탬프를 불러오고 있어요." : translate(locale, localizedMessages.m14ba0b095bf9, "Loading your Stamps.")} />  : resource.state.status === "error" && resource.state.kind === "missing" && creator ? <div className={styles.status} role="status"><p>{locale === "ko" ? "현재 이 최애의 스탬프 활동을 이용할 수 없어요." : translate(locale, localizedMessages.m3f3e69fa36eb, "Stamp activities for this artist are currently unavailable.")}</p><Link className={styles.action} href={`/my?locale=${locale}#community-stamps` as Route}>{locale === "ko" ? "내 스탬프 보기" : translate(locale, localizedMessages.mb43cbc171691, "View my Stamps")}</Link></div> : resource.state.status === "error" ? <p className={styles.status} role="alert">{locale === "ko" ? "스탬프를 불러오지 못했어요." : translate(locale, localizedMessages.m6f4e687b2a1d, "Couldn’t load your Stamps.")} <button className={styles.action} onClick={resource.retry}><RotateCcw aria-hidden="true"/>{locale === "ko" ? "다시 시도" : translate(locale, localizedMessages.mf721ef255caa, "Try again")}</button></p> : <>
      {resource.refreshFailed && <p role="alert" className={styles.status}>{locale === "ko" ? "최신 기록을 확인하지 못했어요." : translate(locale, localizedMessages.m4bdba754452a, "Couldn’t refresh your Stamps.")} <button className={styles.action} onClick={resource.retry}>{locale === "ko" ? "다시 시도" : translate(locale, localizedMessages.m11bce3427a8f, "Retry")}</button></p>}
      {!creator && <div className={styles.artistStampList}>{page &&
        <FanAvatarRail locale={locale} label={title} current={page.key} wrap items={pages.map(item => ({ key: item.key, name: item.name, image: item.image, count: item.stamps.length, onSelect: () => setPicked(item.key) }))} />}
        {page && tierTotal(page.stamps[0]?.celebritySlug ?? undefined, page.stamps)}
        <ul className={styles.recordGrid}>{page?.stamps.map(stamp => <li key={stamp.id} className={styles.recordCard} data-row>
          <FanAction variant="text" className={styles.recordButton} onClick={() => setSelected({ stamp, from: "history" })}>
            <CommunityStampArtwork kind={stamp.kind} locale={locale} size={168} decorative/>
            <FanText as="strong" role="label">{communityStampLabel(stamp.kind, locale)}</FanText>
            <span className={styles.recordFoot}><time dateTime={stamp.issuedAt}>{stampDate(stamp.issuedAt)}</time>{excluded.has(stamp.id) && <FanText role="meta" data-stamp-excluded>{stampTierExcludedText(locale)}</FanText>}</span>
          </FanAction>
        </li>)}
        {kinds.filter(kind => !earned(kind)).map(kind => <li key={kind} className={styles.unearnedCard} data-row><CommunityStampArtwork kind={kind} locale={locale} size={168} decorative/><FanText as="strong" role="label">{communityStampLabel(kind, locale)}</FanText><FanAction variant="text" className={styles.action} href={(kind === "share" ? `/passports?locale=${locale}` : "/celebrities") as Route}>{locale === "ko" ? "받으러 가기" : locale === "mn" ? "Авахаар очих" : "Go earn it"}</FanAction></li>)}</ul></div>}
      <ul hidden={!creator} className={styles.rows} data-wide={kinds.length > 5 || undefined}>{kinds.map(kind => {
        const stamp = earned(kind); const extra = more.find(item => item.kind === kind);
        const href = creator ? kind === "daily_checkin" ? `${creatorHomeHref(creator)}?locale=${locale}#daily-checkin` : boardHref(creator, locale, { source: "fans" }) : kind === "share" ? `/passports?locale=${locale}` : `/celebrities?locale=${locale}`;
        return <li className={styles.row} data-earned={!!stamp} key={kind}>
          <CommunityStampArtwork kind={kind} locale={locale} className={styles.art} decorative/>
          <span className={styles.rowName}><strong>{communityStampLabel(kind, locale)}</strong>{stamp && <span className={styles.state}><Check aria-hidden="true"/>{locale === "ko" ? "획득" : translate(locale, localizedMessages.ma5f24c183a36, "Earned")}</span>}</span>
          {stamp ? <div className={styles.cardActions}><button className={styles.action} onClick={() => setSelected({ stamp, from: "card" })}>{locale === "ko" ? "스탬프 보기" : translate(locale, localizedMessages.mc4481ae2313e, "View Stamp")}</button>{kind === "share" && creator && <SharePassport quiet creator={{ slug: creator, name: creator }} locale={locale}/>}</div> : extra ? <Link className={styles.action} href={`${extra.href}${extra.href.includes("?") ? "&" : "?"}locale=${locale}` as Route}>{locale === "ko" ? "받으러 가기" : "Go earn it"}</Link> : kind === "welcome" ? <button className={styles.action} disabled={busy} onClick={() => void run("welcome")}>{locale === "ko" ? "가입 스탬프 받기" : translate(locale, localizedMessages.m41ade7763a1c, "Get welcome Stamp")}</button> : kind === "invite" ? <button className={styles.action} disabled={busy} onClick={() => { setInviteOpen(true); void run("invite-code"); }}>{locale === "ko" ? "친구 초대하기" : translate(locale, localizedMessages.ma5023c1cc581, "Invite a friend")}</button> : kind === "share" && creator ? <SharePassport quiet creator={{ slug: creator, name: creator }} locale={locale}/> : <Link className={styles.action} href={href as Route}>{kind === "daily_checkin" ? (locale === "ko" ? "출석하러 가기" : translate(locale, localizedMessages.md29cb19a1b1d, "Check in")) : kind === "share" ? (locale === "ko" ? "공유" : translate(locale, shareMessages.m74d551a80196, "Share")) : (locale === "ko" ? "댓글 남기기" : translate(locale, localizedMessages.m2e60da1bfeff, "Leave a comment"))}</Link>}
        </li>;
      })}</ul>
      {!creator && earned("invite") && !inviteOpen && <button className={styles.action} onClick={() => { setInviteOpen(true); void run("invite-code"); }}>{locale === "ko" ? "내 초대코드" : translate(locale, localizedMessages.me2bf91513187, "My invite code")}</button>}
      {inviteOpen && !creator && <div className={styles.invite}>
        <div><h3>{locale === "ko" ? "친구와 함께 받는 스탬프" : translate(locale, localizedMessages.m31e0038fddfe, "A Stamp for both of you")}</h3><div className={styles.codeRow}>{invite ? <><span className={styles.code}>{invite.code}</span><button className={styles.action} onClick={() => void copyCode()}><Copy aria-hidden="true"/>{locale === "ko" ? "복사" : translate(locale, localizedMessages.m8cb1f88e95a6, "Copy")}</button></> : <button className={styles.action} disabled={busy} onClick={() => void run("invite-code")}>{locale === "ko" ? "코드 불러오기" : translate(locale, localizedMessages.m12ad022ac356, "Load code")}</button>}</div></div>
        <form onSubmit={event => { event.preventDefault(); void run("redeem-invite"); }}><label className={styles.label} htmlFor="community-friend-code">{locale === "ko" ? "친구 초대코드" : translate(locale, localizedMessages.mb0c189def1dc, "Friend’s invite code")}</label>{invite?.redeemed ? <p className={styles.help}>{locale === "ko" ? "친구 코드 인증을 완료했어요." : translate(locale, localizedMessages.m6377374626db, "You’ve used a friend’s code.")}</p> : <div className={styles.codeRow}><input id="community-friend-code" className={styles.codeInput} value={code} onChange={event => setCode(event.target.value.toUpperCase())} minLength={6} maxLength={32} autoCapitalize="characters" autoComplete="off" spellCheck={false} required/><button className={styles.action} type="submit" disabled={busy || code.trim().length < 6}>{busy ? (locale === "ko" ? "확인 중" : translate(locale, localizedMessages.m92e882a00096, "Checking")) : (locale === "ko" ? "코드 인증" : translate(locale, localizedMessages.m7d3af7aab389, "Use code"))}</button></div>}</form>
      </div>}
    </>}
    {message && <p role={failed ? "alert" : "status"} className={`${styles.status} ${failed ? styles.error : ""}`}>{message}</p>}
    {visible.length > 0 && <div ref={history} id="community-stamp-history" className={styles.history} data-stamp-history hidden={!historyOpen}>{tierTotal(creator, visible)}<ul>{visible.map(stamp => <li key={stamp.id}><button onClick={() => setSelected({ stamp, from: "history" })}><CommunityStampArtwork kind={stamp.kind} locale={locale} size={48} decorative/><span><strong>{communityStampLabel(stamp.kind, locale)}</strong>{excluded.has(stamp.id) && <FanTag tone="neutral" size="sm" className={styles.tierExcluded}>{stampTierExcludedText(locale)}</FanTag>}<small>{stamp.celebritySlug && creatorNames?.[stamp.celebritySlug] ? `${creatorNames[stamp.celebritySlug]} · ` : ""}{new Intl.DateTimeFormat(locale, { calendar: "gregory", timeZone:"Asia/Seoul", year:"numeric",month:"short",day:"numeric" }).format(new Date(stamp.issuedAt))}</small><small className={styles.historyState} title={mintLabel(stamp, locale)}>{mintPhase(stamp) === "done" ? <Check aria-hidden="true"/> : mintPhase(stamp) === "check" ? <CircleAlert aria-hidden="true"/> : <Clock aria-hidden="true"/>}<span>{mintLabel(stamp, locale)}</span></small></span></button></li>)}</ul></div>}
    {selected && <StampDialog stamp={visible.find(stamp => stamp.id === selected.stamp.id) ?? selected.stamp} locale={locale} close={() => setSelected(null)} showHistory={selected.from === "card" ? () => { setSelected(null); setHistoryOpen(true); setHistoryFocus(count => count + 1); } : undefined}/>}
  </section>;
}
function mintPhase(stamp: CommunityStamp) {
  return stamp.mint.status === "minted" && stamp.mint.txHash ? "done" : stamp.mint.status === "permanent_failure" || stamp.mint.status === "minted" ? "check" : "pending";
}
function mintLabel(stamp: CommunityStamp, locale: Locale) {
  const phase = mintPhase(stamp);
  return phase === "done" ? (locale === "ko" ? "등록 완료" : translate(locale, localizedMessages.m5b1e0c7a9d31, "Registered")) : phase === "check" ? (locale === "ko" ? "확인 필요" : translate(locale, localizedMessages.m7c2d4f8e1a65, "Needs review")) : (locale === "ko" ? "등록 중" : translate(locale, localizedMessages.m9e3a6b1d5f42, "Registering"));
}
function StampDialog({ stamp, locale, close, showHistory }: { stamp: CommunityStamp; locale: Locale; close: () => void; showHistory?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    const trigger = document.activeElement;
    node?.showModal();
    return () => { node?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus(); };
  }, []);
  const phase = mintPhase(stamp);
  const mintText = phase === "done" ? (locale === "ko" ? "기록 등록이 완료됐어요." : translate(locale, localizedMessages.mb2d78c607ac6, "Record registration is complete.")) : phase === "check" ? (locale === "ko" ? "기록 등록 상태를 확인해 주세요." : translate(locale, localizedMessages.ma9cc402faf99, "Check the record registration status.")) : (locale === "ko" ? "기록을 등록하고 있어요." : translate(locale, localizedMessages.mb7d9b53a9daa, "Registering your record."));
  return <dialog ref={dialog} className={styles.dialog} onCancel={close} onClose={close} aria-labelledby="community-stamp-detail-title"><button className={styles.close} onClick={close} aria-label={locale === "ko" ? "닫기" : translate(locale, localizedMessages.m3fe0e05ee0cd, "Close")}><X aria-hidden="true"/></button><CommunityStampArtwork kind={stamp.kind} locale={locale} className={styles.art} size={168} decorative/><h2 id="community-stamp-detail-title">{communityStampLabel(stamp.kind, locale)}</h2><p>{locale === "ko" ? "받은 날" : translate(locale, localizedMessages.m73886047197c, "Earned on")} · <time dateTime={stamp.issuedAt}>{new Intl.DateTimeFormat(locale, { calendar: "gregory", year:"numeric",month:"long",day:"numeric",timeZone:"Asia/Seoul" }).format(new Date(stamp.issuedAt))}</time></p><p>{mintText}</p>{showHistory && <FanAction variant="text" className={styles.action} onClick={showHistory}>{locale === "ko" ? "등록 기록 보기" : translate(locale, localizedMessages.ma33046b6d7ff, "View registration record")}</FanAction>}{phase === "done" && <a className={styles.quietLink} href={`https://sepolia-explorer.giwa.io/tx/${stamp.mint.txHash}`} target="_blank" rel="noopener noreferrer">{locale === "ko" ? "탐색기에서 확인" : translate(locale, localizedMessages.mb4f8a2c6e903, "View on explorer")}</a>}</dialog>;
}
