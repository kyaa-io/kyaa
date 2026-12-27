"use client";

import questionContextCopy from "./question-context-copy.json";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { untypedRouter } from "@/lib/navigation/untyped";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { contextLabels, questionContext } from "@/features/chemi/domain/question-context";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { ChevronLeft, Droplet, Flame, Gem, Mountain, Sprout } from "@/components/fan-ui/fan-icons";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { useOwnedFanResource } from "@/components/fan-ui/use-owned-fan-resource";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import {
  birthIsoToText, birthRequest, birthTextToIso, draftFromBirth, sameDraft, timeFromApi, timeToApi, type BirthDraft, type BirthTime,
} from "@/features/chemi/domain/birth-form";
import { chemiProfileResponseSchema, type ChemiBirthMark, type ChemiProfileResponse } from "@/features/chemi/domain/contracts/profile";
import type { AppLocale } from "@/i18n/locales";
import { fillCopy, type MyBirthCopy } from "../frame/birth-copy";
import { timeLabel } from "../frame/birth-fields";
import { BirthSheet, type BirthSheetMode, type SaveResult } from "./birth-sheet";
import { ConsentDialog, PartnerWipeDialog, WipeDialog } from "./birth-dialogs";
import { BirthLoginGate } from "./birth-login-gate";
import { PartnerSheet, type Partner, type PartnerDraft } from "./partner-sheet";
import styles from "./my-birth.module.css";

export type MyBirthUses = readonly { id: "saju" | "fortune" | "star"; name: string; href: string | null; image: string }[];

const parseProfile = (value: unknown) => chemiProfileResponseSchema.parse(value);
const MARK_ICONS = { wood: Sprout, fire: Flame, earth: Mountain, metal: Gem, water: Droplet } as const;
const kstParts = (iso: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { year: pick("year"), month: Number(pick("month")), day: Number(pick("day")), text: `${pick("year")}.${pick("month")}.${pick("day")}` };
};

type Overlay = { kind: "birth"; mode: BirthSheetMode } | { kind: "partner"; id: string | null } | { kind: "wipe" } | { kind: "partner-wipe"; id: string } | null;
type FlashKey = "date" | "time" | "gender" | "place" | "saju" | "fortune" | "star";

/**
 * MY › 내 생일 정보(시안 11-2 7차). 내 정보 카드(생일 표지·고치기 또는 30일 잠금) · 궁합 상대 · 동의 · 모두 지우기와 '쓰는 곳' 레일.
 * `launch`(운영 조합)는 궁합 상대 카드와 별자리 운세를 두지 않고, 지우기 확인에서 남는 것을 보이지 않는다.
 */
export function MyBirthScreen({ locale, copy, uses, launch, questionContextEnabled = false }: Readonly<{ locale: AppLocale; copy: MyBirthCopy; uses: MyBirthUses; launch: boolean; questionContextEnabled?: boolean }>) {
  const router = useRouter();
  const auth = useByUsAuth();
  const { state, retry } = useOwnedFanResource("/api/chemi/profile", parseProfile, auth);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<ReadonlySet<FlashKey>>(new Set());

  // 저장 직후 값 강조는 다음 조작(누름·키)이나 화면을 떠날 때 끈다. 움직임 줄이기에서는 움직임 없이 색만 켜 둔다(CSS).
  useEffect(() => {
    if (flash.size === 0) return;
    const clear = () => setFlash(new Set());
    const events = ["pointerdown", "keydown"] as const;
    events.forEach((type) => addEventListener(type, clear, true));
    return () => events.forEach((type) => removeEventListener(type, clear, true));
  }, [flash]);

  const request = useCallback(async (method: string, url: string, body?: unknown) => {
    const token = await auth.getAccessToken();
    return fetch(url, {
      method, cache: "no-store", body: body === undefined ? undefined : JSON.stringify(body),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
  }, [auth]);

  const goBack = () => { if (window.history.length > 1) router.back(); else untypedRouter(router).push(`/my?locale=${locale}`); };
  const header = <div className={styles.pagehead}>
    <FanIconButton className={styles.back} aria-label={copy.back} onClick={goBack}><FanIcon icon={ChevronLeft} /></FanIconButton>
    <FanHeading as="h1">{copy.title}</FanHeading>
  </div>;

  if (state.status === "error" && state.kind === "auth") {
    return <div className={styles.screen}>{header}<BirthLoginGate locale={locale} copy={copy} /></div>;
  }
  if (state.status === "loading") return <div className={styles.screen}>{header}<BirthSkeleton locale={locale} copy={copy} uses={uses} launch={launch} /></div>;
  if (state.status === "error") {
    const failLine = <FanText as="p" role="meta">{copy.loadFail}</FanText>;
    return <div className={styles.screen}>{header}
      <div className={styles.columns}>
        <div className={styles.maincol}>
          <FanSurface as="section" className={`${styles.card} ${styles.me}`} aria-labelledby="my-birth-me">
            <div className={styles.sechead}><FanHeading id="my-birth-me">{copy.meTitle}</FanHeading></div>
            <div className={styles.cardState} role="alert">{failLine}<FanAction variant="neutral" size="sm" onClick={retry}>{copy.retry}</FanAction></div>
          </FanSurface>
          {launch ? null : <FanSurface as="section" className={`${styles.card} ${styles.partners}`} aria-labelledby="my-birth-partners">
            <div className={styles.sechead}><FanHeading id="my-birth-partners">{copy.partnersTitle}</FanHeading></div>
            <div className={styles.cardState}>{failLine}</div>
          </FanSurface>}
          <FanSurface as="section" className={`${styles.card} ${styles.agreed}`} data-floating-dm-avoid="" aria-labelledby="my-birth-consent">
            <div className={styles.sechead}><FanHeading id="my-birth-consent">{copy.consentTitle}</FanHeading></div>
            <div className={styles.cardState}>{failLine}</div>
          </FanSurface>
        </div>
        <UsesRail copy={copy} uses={uses} status={() => null} />
      </div>
    </div>;
  }

  const profile: ChemiProfileResponse = state.data;
  const { birth, partners, summary } = profile;
  const locked = birth?.editableFrom ? kstParts(birth.editableFrom) : null;
  const calendarName = (calendar: Partner["calendar"]) => ({ solar: copy.solar, lunar: copy.lunar, lunar_leap: copy.lunarLeap })[calendar];
  const genderName = (gender: Partner["gender"]) => (gender === "female" ? copy.female : gender === "male" ? copy.male : null);
  const flashed = (key: FlashKey, node: ReactNode) => flash.has(key) ? <span data-flash="">{node}</span> : <span>{node}</span>;

  // 서버가 존재하지 않는 음력 날짜(없는 윤달 등)를 돌려주면 토스트 대신 입력 판의 날짜 아래에 오류 한 줄을 띄운다.
  const failedSave = async (response: Response | null): Promise<SaveResult> => {
    const body = response?.status === 400 ? await response.json().catch(() => null) : null;
    if (body?.error?.code === "CHEMI_INVALID_DATE") return "invalid-date";
    showFanToast({ title: copy.saveFailed, tone: "error" });
    return "failed";
  };
  const saveBirth = async (draft: BirthDraft): Promise<SaveResult> => {
    const previous = birth ? draftFromBirth(birth) : null;
    const response = await request("PUT", "/api/chemi/profile/birth", birthRequest(draft)).catch(() => null);
    if (!response?.ok) return failedSave(response);
    if (previous) {
      const changed = new Set<FlashKey>();
      if (previous.dateText !== draft.dateText || previous.calendar !== draft.calendar) changed.add("date");
      if (JSON.stringify(previous.time) !== JSON.stringify(draft.time)) changed.add("time");
      if (previous.gender !== draft.gender) changed.add("gender");
      if (previous.place !== draft.place) changed.add("place");
      // 칩마다 서버 계산이 실제로 쓰는 값이 바뀐 때만 '새' 표시를 한다(server/chemi-reading/routes.ts).
      // 사주(calculateSaju) = 생일·시간·성별(성별은 대운의 순행·역행과 시작 나이를 정한다), 오늘의 운세(computeDailyFortune) = 생일·시간·성별, 별자리(natalChart) = 생일·시간·태어난 곳.
      const birthOrTime = changed.has("date") || changed.has("time");
      if (birthOrTime || changed.has("gender")) changed.add("saju");
      if (birthOrTime || changed.has("gender")) changed.add("fortune");
      if (birthOrTime || changed.has("place")) changed.add("star");
      setFlash(changed);
      // 서버가 '고치기'로 세지 않은 저장(비어 있던 시간·태어난 곳을 처음 채움)은 고쳤다고 말하지 않는다.
      const firstFill = (await response.json().catch(() => null) as { edited?: boolean } | null)?.edited === false;
      if (!sameDraft(previous, draft)) showFanToast({ title: firstFill ? copy.savedFirstToast : copy.savedToast, tone: "success" });
    }
    retry();
    return "saved";
  };
  const savePartner = (id: string | null) => async (draft: PartnerDraft): Promise<SaveResult> => {
    const body = { nickname: draft.nickname, birthDate: birthTextToIso(draft.dateText) as string, calendar: draft.calendar, ...timeToApi(draft.time), gender: draft.gender };
    const response = await (id
      ? request("PATCH", "/api/chemi/partners", { partnerId: id, ...body })
      : request("POST", "/api/chemi/partners", { ...body, source: "saju" })).catch(() => null);
    if (!response?.ok) return failedSave(response);
    retry();
    return "saved";
  };
  const wipe = async (method: "DELETE", url: string, body: unknown, done: string, after: () => void) => {
    setBusy(true);
    const response = await request(method, url, body).catch(() => null);
    setBusy(false);
    if (!response?.ok) { showFanToast({ title: copy.deleteFailed, tone: "error" }); return; }
    setOverlay(null);
    showFanToast({ title: done, tone: "success" });
    after();
    retry();
  };

  const mark = profile.birthMark;
  const editing = overlay?.kind === "partner" ? partners.find((partner) => partner.id === overlay.id) ?? null : null;
  const partnerDraft = (partner: Partner): PartnerDraft => ({
    nickname: partner.nickname, dateText: birthIsoToText(partner.birthDate), calendar: partner.calendar, time: timeFromApi(partner.birthTime, partner.timePrecision), gender: partner.gender,
  });
  const timeText = (time: BirthTime) => timeLabel(time, copy);

  const meValue = (key: "date" | "time" | "gender" | "place", value: string | null, fillable = false) => <div>
    <FanText as="dt" role="meta">{{ date: copy.fieldDate, time: copy.fieldTime, gender: copy.fieldGender, place: copy.fieldPlace }[key]}</FanText>
    <FanText as="dd" role={value ? "item" : "body"} className={value ? undefined : styles.none}>
      {value ? flashed(key, value) : <>{copy.none}{fillable ? <FanAction variant="text" size="sm" className={styles.fillAction} ariaLabel={fillCopy(copy.fillAria, { field: key === "time" ? copy.fieldTime : copy.fieldPlace })} onClick={() => setOverlay({ kind: "birth", mode: "fill" })}>{copy.fill}</FanAction> : null}</>}
    </FanText>
  </div>;

  const meCard = <FanSurface as="section" className={`${styles.card} ${styles.me}`} aria-labelledby="my-birth-me">
    <div className={styles.sechead}>
      <FanHeading id="my-birth-me">{copy.meTitle}</FanHeading>
      {mark ? <BirthMark mark={mark} copy={copy} /> : null}
      {!birth ? <FanAction variant="primary" size="sm" className={styles.push} onClick={() => setOverlay({ kind: "birth", mode: "first" })}>{copy.enter}</FanAction>
        : locked ? <FanText role="meta" className={styles.push}>{fillCopy(copy.lock, { date: fillCopy(copy.monthDay, { month: locked.month, day: locked.day }) })}</FanText>
        : <FanAction variant="neutral" size="sm" className={styles.push} onClick={() => setOverlay({ kind: "birth", mode: "edit" })}>{copy.edit}</FanAction>}
    </div>
    <dl className={styles.facts}>
      {meValue("date", birth ? `${birthIsoToText(birth.birthDate)} · ${calendarName(birth.calendar)}` : null)}
      {meValue("time", birth ? timeText(timeFromApi(birth.birthTime, birth.timePrecision)) : null, Boolean(locked))}
      {meValue("gender", birth ? (genderName(birth.gender) ?? copy.noGender) : null)}
      {meValue("place", birth?.birthPlace ?? null, Boolean(locked))}
    </dl>
  </FanSurface>;

  const partnerCard = !launch && birth ? <FanSurface as="section" className={`${styles.card} ${styles.partners}`} aria-labelledby="my-birth-partners">
    <div className={styles.sechead}>
      <FanHeading id="my-birth-partners">{copy.partnersTitle}</FanHeading>
      {partners.length ? <FanText role="meta" className={styles.push}>{partners.length}/{profile.partnerLimit}</FanText> : null}
    </div>
    <ul className={styles.people}>
      {partners.map((partner) => {
        const metas = [`${birthIsoToText(partner.birthDate)}${partner.calendar === "solar" ? "" : ` ${calendarName(partner.calendar)}`}`, timeText(timeFromApi(partner.birthTime, partner.timePrecision)) ?? copy.timeUnknown, genderName(partner.gender)].filter(Boolean);
        return <li key={partner.id} data-row="">
          <span className={styles.who}><FanText as="strong" role="item">{partner.nickname}</FanText><FanText role="meta" className={styles.meta}>{metas.map((meta) => <span key={meta}>{meta}</span>)}</FanText></span>
          <span className={styles.acts}>
            <FanAction variant="text" ariaLabel={fillCopy(copy.partnerEditAria, { name: partner.nickname })} onClick={() => setOverlay({ kind: "partner", id: partner.id })}>{copy.partnerEdit}</FanAction>
            <FanAction variant="text" className={`${styles.quiet} ${styles.flushEnd}`} ariaLabel={fillCopy(copy.partnerDeleteAria, { name: partner.nickname })} onClick={() => setOverlay({ kind: "partner-wipe", id: partner.id })}>{copy.partnerDelete}</FanAction>
          </span>
        </li>;
      })}
      {partners.length === 0 ? <li className={styles.solo} data-row=""><FanAction variant="text" className={styles.flushStart} onClick={() => setOverlay({ kind: "partner", id: null })}>{copy.partnerNew}</FanAction></li> : null}
    </ul>
  </FanSurface> : null;

  const consentCard = birth && profile.consent ? <FanSurface as="section" className={`${styles.card} ${styles.agreed}`} data-floating-dm-avoid="" aria-labelledby="my-birth-consent">
    <div className={styles.sechead}>
      <FanHeading id="my-birth-consent">{copy.consentTitle}</FanHeading>
      <FanText role="meta" className={styles.push}>{fillCopy(copy.consentDate, { date: kstParts(profile.consent.at).text })}</FanText>
    </div>
    <div className={styles.consent}><FanText role="body">{copy.consentItem}</FanText><FanAction variant="text" className={styles.flushEnd} onClick={() => setConsentOpen(true)}>{copy.consentView}</FanAction></div>
  </FanSurface> : null;

  const status = (id: "saju" | "fortune" | "star") => {
    if (!birth) return null;
    const fresh = flash.has(id as FlashKey);
    if (id === "saju") return fresh ? { text: copy.useSajuFresh, fresh } : summary.sajuReading ? { text: copy.useSajuReady, fresh } : null;
    // 오늘 결과는 하루 안에 그대로 다시 보이므로 내일부터 바뀐다고 알린다. 바꾼 칸이 시간 하나면 '새 태어난 시간', 성별 하나면 '새 성별', 태어난 곳 하나면 '새 태어난 곳'.
    const only = (key: FlashKey) => (["date", "time", "gender", "place"] as const).every((field) => (field === key) === flash.has(field));
    const tomorrowText = only("time") ? copy.useTimeFresh : only("gender") ? copy.useGenderFresh : copy.useFortuneFresh;
    if (id === "fortune") return fresh ? { text: tomorrowText, fresh } : summary.fortuneToday ? { text: copy.useTodayReady, fresh } : null;
    if (!summary.starToday) return null;
    if (!fresh) return { text: copy.useTodayReady, fresh };
    return { text: only("place") ? copy.useStarFresh : tomorrowText, fresh };
  };

  return <div className={styles.screen}>
    {header}
    <div className={styles.columns}>
      <div className={styles.maincol}>
        {meCard}
        {partnerCard}
        {consentCard}
        {birth && questionContextEnabled && <QuestionContextCard locale={locale} copy={copy} />}
        {birth ? <FanAction variant="text" className={`${styles.wipeButton} ${styles.flushStart}`} onClick={() => setOverlay({ kind: "wipe" })}>{copy.wipe}</FanAction> : null}
      </div>
      <UsesRail copy={copy} uses={uses} status={status} />
    </div>
    {overlay?.kind === "birth" ? <BirthSheet key={overlay.mode} mode={overlay.mode} initial={birth ? draftFromBirth(birth) : null} copy={copy} onSave={saveBirth} onClose={() => setOverlay(null)} onOpenConsent={() => setConsentOpen(true)} /> : null}
    {overlay?.kind === "partner" && (overlay.id === null || editing) ? <PartnerSheet key={overlay.id ?? "new"} initial={editing ? partnerDraft(editing) : null} copy={copy} onSave={savePartner(overlay.id)} onDelete={() => setOverlay({ kind: "partner-wipe", id: overlay.id as string })} onClose={() => setOverlay(null)} /> : null}
    {overlay?.kind === "wipe" ? <WipeDialog copy={copy} summary={summary} launch={launch} busy={busy} onConfirm={() => wipe("DELETE", "/api/chemi/profile/birth", undefined, copy.deletedToast, () => setFlash(new Set()))} onClose={() => setOverlay(null)} /> : null}
    {overlay?.kind === "partner-wipe" ? <PartnerWipeDialog copy={copy} name={partners.find((partner) => partner.id === overlay.id)?.nickname ?? ""} busy={busy} onConfirm={() => wipe("DELETE", "/api/chemi/partners", { partnerId: overlay.id }, copy.partnerDeletedToast, () => undefined)} onClose={() => setOverlay(null)} /> : null}
    {consentOpen ? <ConsentDialog copy={copy} onClose={() => setConsentOpen(false)} /> : null}
  </div>;
}

const contextPath = "/api/chemi/profile/question-context";
function parseQuestionContext(value: unknown) {
  if (!value || typeof value !== "object") throw Error("Invalid question context");
  const entry = value as Record<string, unknown>;
  return [...questionContext.work, ...questionContext.love].filter((status) =>
    status === entry.work || status === entry.love,
  );
}

function QuestionContextCard({ locale, copy }: { locale: AppLocale; copy: MyBirthCopy }) {
  const auth = useByUsAuth();
  const { state, retry } = useOwnedFanResource(contextPath, parseQuestionContext, auth);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const detailsCopy = questionContextCopy[locale];
  if (state.status === "loading") return null;
  if (state.status === "error") return <FanSurface as="section" className={`${styles.card} ${styles.questionContext}`} aria-labelledby="my-question-context">
    <div className={styles.sechead}><FanHeading id="my-question-context">{detailsCopy.title}</FanHeading></div>
    <div className={styles.cardState} role="alert">
      <FanText as="p" role="meta">{copy.loadFail}</FanText>
      <FanAction variant="neutral" size="sm" onClick={retry}>{copy.retry}</FanAction>
    </div>
  </FanSurface>;
  if (!state.data.length) return null;
  async function remove() {
    setBusy(true);
    try {
      const response = await fetch(contextPath, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${await auth.getAccessToken()}` },
      });
      if (!response.ok) throw Error();
      setConfirm(false);
      retry();
      showFanToast({ title: detailsCopy.removed, tone: "success" });
    } catch {
      showFanToast({ title: copy.deleteFailed, tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  return <FanSurface as="section" className={`${styles.card} ${styles.questionContext}`} aria-labelledby="my-question-context">
    <div className={styles.sechead}>
      <FanHeading id="my-question-context">{detailsCopy.title}</FanHeading>
      <FanAction variant="text" size="sm" className={styles.push} onClick={() => setConfirm(true)}>
        {detailsCopy.remove}
      </FanAction>
    </div>
    <FanText as="p" role="body" className={styles.questionValues}>{state.data.map((value) => contextLabels[value][locale]).join(" · ")}</FanText>
    {confirm && <FanDialog
      open
      onOpenChange={(open) => { if (!open && !busy) setConfirm(false); }}
      title={detailsCopy.confirm}
      closeLabel={copy.close}
      secondary={{ label: copy.cancel, onClick: () => setConfirm(false), disabled: busy }}
      primary={{ label: detailsCopy.remove, variant: "danger", loading: busy, onClick: () => void remove() }}
    />}
  </FanSurface>;
}

/** 쓰는 곳: 고정 링크라 읽기에 실패해도 그대로 보인다. 상태 줄만 읽은 값에서 온다. */
function UsesRail({ copy, uses, status }: Readonly<{ copy: MyBirthCopy; uses: MyBirthUses; status: (id: MyBirthUses[number]["id"]) => { text: string; fresh: boolean } | null }>) {
  return <aside className={styles.uses} aria-labelledby="my-birth-uses">
    <div className={styles.sechead}><FanHeading id="my-birth-uses">{copy.usesTitle}</FanHeading></div>
    <div className={styles.tiles}>
      {uses.map((use) => {
        const value = status(use.id);
        const content = <>
          <img className={styles.pic} src={use.image} alt="" width={512} height={512} loading="lazy" decoding="async" />
          <span className={styles.tilebody}><FanText as="strong" role="item">{use.name}</FanText>{value ? <FanText as="div" role="meta">{value.fresh ? <span data-flash="">{value.text}</span> : value.text}</FanText> : null}</span>
        </>;
        return use.href ? <Link key={use.id} className={styles.tile} href={use.href as Route}>{content}</Link> : <div key={use.id} className={styles.tile}>{content}</div>;
      })}
    </div>
  </aside>;
}

/** 생일의 해와 그 해 천간의 오행: 을해년 · 돼지띠. 설명 문장 없이 핑크 틴트 알약 하나. */
function BirthMark({ mark, copy }: Readonly<{ mark: NonNullable<ChemiBirthMark>; copy: MyBirthCopy }>) {
  return <span className={styles.birthmark} data-element={mark.element}>
    <FanIcon icon={MARK_ICONS[mark.element]} size={20} />
    <FanText role="label">{fillCopy(copy.birthMark, { ganji: `${mark.stem}${mark.branch}`, animal: mark.animal })}</FanText>
  </span>;
}

/** 읽는 동안: 실제와 같은 칸·높이의 핑크 틴트 막대(FanSkeleton). */
function BirthSkeleton({ locale, copy, uses, launch, questionContextEnabled = false }: Readonly<{ locale: AppLocale; copy: MyBirthCopy; uses: MyBirthUses; launch: boolean; questionContextEnabled?: boolean }>) {
  return <div className={styles.columns} aria-busy="true">
    <FanSkeletonStatus locale={locale} />
    <div className={styles.maincol}>
      <FanSurface as="section" className={styles.card}>
        <div className={styles.sechead}><FanHeading>{copy.meTitle}</FanHeading><FanSkeleton shape="block" width={72} height={36} className={styles.push} /></div>
        <dl className={styles.facts}>{[0, 1, 2, 3].map((index) => <div key={index}><dt><FanSkeleton width={64} height={16} /></dt><dd><FanSkeleton width={104} height={24} /></dd></div>)}</dl>
      </FanSurface>
      {launch ? null : <FanSurface as="section" className={`${styles.card} ${styles.partners}`}>
        <div className={styles.sechead}><FanHeading>{copy.partnersTitle}</FanHeading></div>
        <ul className={styles.people}>{[0, 1].map((index) => <li key={index} data-row=""><span className={styles.who}><FanSkeleton width={56} height={24} /><FanSkeleton width={176} height={18} /></span></li>)}</ul>
      </FanSurface>}
      <FanSurface as="section" className={`${styles.card} ${styles.agreed}`} data-floating-dm-avoid="">
        <div className={styles.sechead}><FanHeading>{copy.consentTitle}</FanHeading></div>
        <div className={styles.consent}><FanSkeleton width={200} height={20} /></div>
      </FanSurface>
    </div>
    <aside className={styles.uses}>
      <div className={styles.sechead}><FanHeading>{copy.usesTitle}</FanHeading></div>
      <div className={styles.tiles}>{uses.map((use) => <div key={use.id} className={styles.tile}><FanSkeleton shape="block" className={styles.pic} /><span className={styles.tilebody}><FanSkeleton width={80} height={22} /><FanSkeleton width={96} height={18} /></span></div>)}</div>
    </aside>
  </div>;
}
