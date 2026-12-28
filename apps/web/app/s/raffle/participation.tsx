'use client';

import { ga4Active, sendGa4Event } from '@/features/analytics/client/ga4-client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { FanPrintStamp } from '@/components/fan-ui/fan-print';
import { Check, Link2, Share2, Ticket } from '@/components/fan-ui/fan-icons';
import { FanActivityStamp } from '@/components/fan-ui/fan-activity-stamp';
import { FanHeading } from '@/components/fan-ui/fan-heading';
import { FanSurface } from '@/components/fan-ui/fan-surface';
import { FanIcon } from '@/components/fan-ui/fan-icon';
import { FanDisplay } from '@/components/fan-ui/fan-display';
import { growthSignupCopy } from '@/i18n/growth-signup';
import type { AppLocale } from '@/i18n/locales';
import { marketingConsentCopy, marketingConsentPatch } from '@/features/notification/marketing-consent-copy';
import { signupRaffleText } from '@/i18n/catalogs/signup-raffle';
import { raffleInviteText, raffleLongformText, raffleOddsText, type SignupRaffleLongformKey } from '@/i18n/catalogs/signup-raffle-longform';
import { raffleInviteCode, raffleShareHref } from '@/features/benefit/domain/signup-event';
import { communityInviteSchema } from '@/features/community-stamps/domain/community-stamps';
import { communityStampAction } from '@/features/community-stamps/ui/use-community-stamps';
import { useByUsAuth } from '@/features/auth/client/cognito-auth';
import { FanAction, FanActionStatus } from '@/components/fan-ui/fan-action';
import { useStickyBarClearance } from '@/components/fan-shell/use-sticky-bar-clearance';
import { embeddedApp, requiresGoogleBrowserHandoff } from '@/components/login-browser-policy';
import type { RaffleCapsuleResult } from '@/features/capsule-machine/raffle-result-capsule';
import { RaffleResultEntry } from './result-entry';
import { RaffleNextSteps, type RaffleNextStep } from './next-steps';
import { WebPushPrompt } from '@/features/notification/ui/web-push-prompt';
import { InAppBrowserArt } from '@/components/in-app-browser-art';
import { raffleNextStepsText } from '@/i18n/catalogs/raffle-next-steps';
import { withCarriedTouch } from '@/features/analytics/client/carry-touch';
import { signupRaffleResultSchema } from '@/server/signup-event/result';
import { raffleAftercareText, raffleAnnounceMoment } from '@/i18n/catalogs/raffle-aftercare';
import styles from './raffle.module.css';

/** 개발 서버에서 로그인 없이 상태별 화면을 보기 위한 표시 전용 값(서버 규칙·API와 무관). */
export type RafflePreview = 'in' | 'entered' | 'passport' | 'done' | 'error' | 'won' | 'lost' | 'waiting' | undefined;

type Ctx = {
  locale: AppLocale; closed: boolean; closesAt: number; /** 결과 발표 시각(공식 규칙 12/18 20:00 KST)과 지났는지. 마감 뒤 발표 전이 기다림 구간이다. */ announcesAt: number; announced: boolean; /** 발표 뒤인데 추첨이 아직 저장되지 않음 */ preparing: boolean; luckyDrawOpen: boolean; now: number; ready: boolean; signedIn: boolean; pending: boolean; entered: boolean;
  passport: boolean; community: boolean; error: boolean;
  /** 서버가 센 내 당첨 기회 수와 내 링크로 가입·응모한 친구 수. 서버 값을 받기 전에는 없다(화면이 지어내지 않는다). */
  chances?: number; friends?: number;
  /** 응모한 모든 회원의 당첨 기회 합계(서버 값, 대략 확률의 분모). 못 읽으면 없다. */
  totalChances?: number;
  /** 추첨 방식대로 서버가 센 지금 내 당첨 확률(0~1). */
  winChance?: number;
  /** 서버가 이벤트 시간대의 날짜로 센 값: 오늘 출석 횟수 · 이어서 출석한 날 수 · 다음 날이 열리는 시각(밀리초) · 응모한 날로부터 지난 날 수. 서버 값을 받기 전에는 없다. */
  attendedToday?: number; streak?: number; nextDayAt?: number; daysSinceEntry?: number;
  /** 내 친구 초대 코드(로그인했을 때만). 공유 주소에 붙는다. */
  inviteCode?: string; invited: boolean;
  /** 초대 링크로 들어온 친구에게 보일 초대한 사람의 닉네임(서버가 읽은 값). 없으면 일반 문구. */
  inviterName?: string;
  /** 마감 뒤 내 결과(서버에 저장된 추첨이 있고 내가 응모했을 때만). 추첨 전·미응모·조회 실패는 없다. */
  result?: RaffleCapsuleResult;
  inviteCodeForEntry?: string; enter: () => void; login: () => void; t: (key: SignupRaffleLongformKey, count?: number) => string; s: (key: Parameters<typeof signupRaffleText>[1]) => string;
};
const RaffleContext = createContext<Ctx | null>(null);
function useRaffle() { const value = useContext(RaffleContext); if (!value) throw new Error('RaffleProvider missing'); return value; }

/** 친구가 준 초대 코드는 가입·로그인으로 화면이 바뀌어도 남아 있어야 해서 이 브라우저에 적어 둔다. 저장소를 못 쓰면 이번 화면에서만 쓴다. */
const inviteKey = 'kyaa:raffle:invite';
const storedInvite = () => { try { return raffleInviteCode(window.localStorage.getItem(inviteKey)); } catch { return undefined; } };
const storeInvite = (code?: string) => { try { if (code) window.localStorage.setItem(inviteKey, code); else window.localStorage.removeItem(inviteKey); } catch { /* 저장소 없음 */ } };
/** 비로그인으로 응모를 누르면 로그인·가입에서 돌아왔을 때 그대로 응모한다(① 응모 → ② 가입·로그인, 대표 2026-11-23). 한 번 읽으면 지운다. */
const enterKey = 'kyaa:raffle:enter';
const takeEnterIntent = () => { try { const wants = window.sessionStorage.getItem(enterKey) === '1'; window.sessionStorage.removeItem(enterKey); return wants; } catch { return false; } };
const keepEnterIntent = () => { try { window.sessionStorage.setItem(enterKey, '1'); } catch { /* 저장소 없음: 주소의 ?enter=1이 남는다 */ } };
function RaffleEmailConsent({ locale }: { locale: AppLocale }) {
  const { authenticated, getAccessToken } = useByUsAuth();
  const [consent, setConsent] = useState<boolean>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const readOrUpdate = useCallback(async (value?: boolean) => {
    const token = await getAccessToken();
    if (!token) throw new Error('auth');
    const response = await fetch('/api/notifications/preferences', {
      method: value === undefined ? 'GET' : 'PATCH',
      cache: 'no-store',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: value === undefined ? undefined : JSON.stringify(marketingConsentPatch(value)),
    });
    if (!response.ok) throw new Error('preferences');
    const body = await response.json();
    if (typeof body.preferences?.marketingNotifications !== 'boolean') throw new Error('preferences');
    return body.preferences.marketingNotifications as boolean;
  }, [getAccessToken]);
  useEffect(() => {
    let live = true;
    setConsent(undefined);
    if (authenticated) void readOrUpdate().then(value => { if (live) setConsent(value); }).catch(() => {});
    return () => { live = false; };
  }, [authenticated, readOrUpdate]);
  async function update(value: boolean) {
    setPending(true);
    setFailed(false);
    try { const next = await readOrUpdate(value); setConsent(next); sendGa4Event('raffle_notify', { choice: next ? 'on' : 'off' }); }
    catch { setFailed(true); }
    finally { setPending(false); }
  }
  const copy = marketingConsentCopy[locale];
  return <div className={styles.consent} data-raffle-consent>
    <label><input type="checkbox" checked={consent === true} disabled={pending || consent === undefined}
      onChange={event => void update(event.currentTarget.checked)} /><FanDisplay role="strong">{copy.title}</FanDisplay></label>
    <FanDisplay role="caption" as="p" className={styles.muted}>{copy.detail}</FanDisplay>
    {failed && <p className={styles.enterError} role="alert"><FanDisplay role="caption">{signupRaffleText(locale, 'error')}</FanDisplay></p>}
  </div>;
}

/** 앱 안 브라우저(X 등)에서 Safari·Chrome으로 옮기면 sessionStorage는 따라가지 않는다. 그래서 응모 의도를 주소(?enter=1)에도 싣는다:
 * 로그인 뒤 돌아올 주소와 '링크 복사' 주소가 같은 값이다(감사 RAFFLE-FUNNEL-CHECK-1123 2번). 해시와 개발 미리보기 값은 뺀다. */
export const raffleEnterHref = (href: string) => { const url = new URL(href); url.searchParams.delete('preview'); url.searchParams.set('enter', '1'); url.hash = ''; return url.href; };
const markEnterInAddress = () => { try { window.history.replaceState(window.history.state, '', raffleEnterHref(window.location.href)); } catch { /* sessionStorage 쪽이 남는다 */ } };
/** 주소의 ?enter=1을 읽으면 바로 지운다(한 번만, 새로고침·뒤로 가기로 다시 응모하지 않게). */
const takeEnterFromAddress = () => {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('enter')) return false;
    const wants = url.searchParams.get('enter') === '1';
    url.searchParams.delete('enter');
    window.history.replaceState(window.history.state, '', url.href);
    return wants;
  } catch { return false; }
};
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

type EntryResult = { newEntry?: boolean; entered?: boolean; passportReceived?: boolean; communityJoined?: boolean; chances?: number; friends?: number; totalChances?: number; winChance?: number; attendedToday?: number; streak?: number; nextDayAt?: number; daysSinceEntry?: number; invite?: 'registered' | 'refused' | 'pending' };

export function RaffleProvider({ locale, closed, closesAt, announcesAt = closesAt, announced = closed, drawn, luckyDrawOpen = false, now, preview, invite, inviterName, children }: { locale: AppLocale; closed: boolean; closesAt: number; /** 결과 발표 시각(공식 규칙 12/18 20:00 KST)·지났는지·운영 럭키드로우가 열렸는지. 마감 뒤 발표 전이 기다림 구간이다. 안 주면 마감 시각에 바로 발표. */ announcesAt?: number; announced?: boolean; /** 발표 뒤 서버에 추첨이 저장돼 있는지(못 읽으면 undefined) */ drawn?: boolean; luckyDrawOpen?: boolean; now: number; preview?: RafflePreview; /** 주소의 ?invite= 로 받은 친구의 초대 코드 */ invite?: string; inviterName?: string; children: ReactNode }) {
  const auth = useByUsAuth(), { getAccessToken } = auth;
  const [pending, setPending] = useState(false);
  const [entered, setEntered] = useState(false), [passport, setPassport] = useState(false), [community, setCommunity] = useState(false), [error, setError] = useState(false);
  const [chances, setChances] = useState<number>(), [friends, setFriends] = useState<number>(), [totalChances, setTotalChances] = useState<number>(), [winChance, setWinChance] = useState<number>(), [inviteCode, setInviteCode] = useState<string>();
  const [result, setResult] = useState<RaffleCapsuleResult>();
  const [drawPending, setDrawPending] = useState(false);
  const [daily, setDaily] = useState<Pick<Ctx, 'attendedToday' | 'streak' | 'nextDayAt' | 'daysSinceEntry'>>({});
  const received = useRef<string | undefined>(undefined);
  const p = preview;
  const apply = useCallback((result: EntryResult) => {
    setEntered(!!result.entered); setPassport(!!result.passportReceived); setCommunity(!!result.communityJoined);
    setChances(result.entered ? count(result.chances) : undefined); setFriends(count(result.friends)); setTotalChances(result.entered ? count(result.totalChances) : undefined); setWinChance(result.entered && typeof result.winChance === 'number' && result.winChance >= 0 && result.winChance <= 1 ? result.winChance : undefined);
    setDaily(result.entered ? { attendedToday: count(result.attendedToday), streak: count(result.streak), nextDayAt: count(result.nextDayAt), daysSinceEntry: count(result.daysSinceEntry) } : {});
    // 등록됐거나 등록할 수 없는 코드는 다시 보내지 않는다. 잠시 뒤 다시(pending)만 남겨 둔다.
    if (result.invite && result.invite !== 'pending') { received.current = undefined; storeInvite(); }
  }, []);
  const request = useCallback(async (method: 'GET' | 'POST') => {
    const token = await getAccessToken(); if (!token) throw new Error('auth');
    const code = method === 'POST' ? received.current : undefined;
    const response = await fetch('/api/signup-event/entry', { method, headers: { authorization: `Bearer ${token}`, ...(code ? { 'content-type': 'application/json' } : {}) }, ...(code ? { body: JSON.stringify({ invite: code }) } : {}) });
    if (!response.ok) throw new Error('entry');
    const result = await response.json() as EntryResult;
    if (method === 'POST' && result.newEntry === true) {
      sendGa4Event('raffle_enter', { campaign: 'raffle-1125', method: result.invite === 'registered' ? 'invite' : 'direct' });
    }
    return result;
  }, [getAccessToken]);
  useEffect(() => {
    const code = raffleInviteCode(invite) ?? storedInvite();
    received.current = code;
    if (code) storeInvite(code);
  }, [invite]);
  // 로그인한 회원: 내 응모 상태와 당첨 기회 수를 서버에서 읽는다. 받은 초대 코드가 남아 있고 이미 응모했다면 그 코드를 한 번 더 등록해 본다.
  useEffect(() => {
    if (p || !auth.ready || !auth.authenticated) return;
    let live = true;
    // 마감 뒤에는 내 응모 상태만 읽는다(내 응모 칸). 응모·초대 등록·초대 코드는 마감 전에만.
    if (closed) {
      void request('GET').then(result => { if (live) apply(result); }).catch(() => {});
      return () => { live = false; };
    }
    void (async () => {
      // 둘 다 읽어서 지운다(같은 탭의 sessionStorage, 다른 브라우저로 넘어온 주소의 ?enter=1)
      const fromSession = takeEnterIntent(), fromAddress = takeEnterFromAddress();
      const wants = fromSession || fromAddress;
      try {
        let result = await request('GET');
        if (!result.entered && wants) { if (live) setPending(true); result = { ...await request('POST'), entered: true }; }
        else if (result.entered && received.current) result = await request('POST');
        if (live) apply(result);
      } catch {
        // 응모하러 돌아왔는데 실패하면 조용히 두지 않고 오류 줄(다시 시도)을 보인다. 그 밖에는 응모 전 화면 그대로. 응모 버튼은 여러 번 눌러도 한 번만 기록된다
        if (live && wants) setError(true);
      }
      if (live) setPending(false);
      try { const mine = await communityStampAction(getAccessToken, 'invite-code', {}, value => communityInviteSchema.parse(value)); if (live) setInviteCode(raffleInviteCode(mine.code)); } catch { /* 초대 버튼을 누르면 코드를 다시 요청한다. */ }
    })();
    return () => { live = false; };
  }, [p, closed, auth.ready, auth.authenticated, request, apply, getAccessToken]);
  // 마감 뒤: 서버에 저장된 추첨이 있을 때만 내 결과가 온다(여기서 뽑지 않는다). 못 읽으면 결과 확인 버튼을 내지 않는다.
  useEffect(() => {
    if (p || !closed || !announced || !auth.ready || !auth.authenticated) return;
    let live = true;
    void (async () => {
      try {
        const token = await getAccessToken(); if (!token) return;
        const response = await fetch('/api/signup-event/result', { headers: { authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const mine = signupRaffleResultSchema.parse(await response.json());
        if (live && (mine.state === 'won' || mine.state === 'lost')) setResult(mine);
        if (live && mine.state === 'pending') setDrawPending(true);
      } catch { /* 결과 확인 버튼 없이 마감 줄만 */ }
    })();
    return () => { live = false; };
  }, [p, closed, announced, auth.ready, auth.authenticated, getAccessToken]);
  // 응모한 다음 날부터 다시 열었을 때 한 번(리텐션 측정): 1일·2일·3~6일·7일 이후로 묶는다. 동의 뒤 gtag가 뜨는 걸 잠깐 기다린다.
  const returnDay = daily.daysSinceEntry === undefined || daily.daysSinceEntry < 1 ? undefined : daily.daysSinceEntry >= 7 ? 7 : daily.daysSinceEntry >= 3 ? 3 : daily.daysSinceEntry;
  useEffect(() => {
    if (returnDay === undefined || closed) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      if (ga4Active()) { sendGa4Event('raffle_return', { day: returnDay }); window.clearInterval(timer); }
      else if (++tries >= 10) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [returnDay, closed]);
  const view = {
    signedIn: auth.authenticated || !!p,
    entered: entered || p === 'entered' || p === 'passport' || p === 'done' || p === 'waiting',
    passport: passport || p === 'passport' || p === 'done',
    community: community || p === 'done',
    error: error || p === 'error',
  };
  async function enter() {
    if (closed) return;
    // 개발 서버의 ?preview=in: 로그인·API 없이 응모 순간(요청 중 → 완료 → 도장)만 보여 준다. 운영 빌드에는 preview 값이 오지 않는다.
    if (p === 'in') { setPending(true); window.setTimeout(() => { setPending(false); setEntered(true); }, 400); return; }
    if (!auth.authenticated) { keepEnterIntent(); markEnterInAddress(); auth.login(); return; }
    setPending(true); setError(false);
    try { apply({ ...await request('POST'), entered: true }); }
    catch { setError(true); }
    finally { setPending(false); }
  }
  // 개발 미리보기 won·lost: 로그인·API 없이 결과 팝업만 본다(US$100 당첨 / 미당첨). 운영 빌드에는 preview 값이 오지 않는다.
  const shown = p === 'won' ? { state: 'won' as const, usd: 100 } : p === 'lost' ? { state: 'lost' as const } : result;
  // 발표 시각이 지났는데 추첨이 저장되지 않았으면(서버 확인 또는 내 결과가 pending) 결과 자리에 준비 중 한 줄
  const preparing = announced && !shown && (drawn === false || drawPending);
  const value: Ctx = { locale, closed, closesAt, announcesAt, announced, preparing, luckyDrawOpen, now, ready: auth.ready || !!p, inviteCodeForEntry: raffleInviteCode(invite), pending, ...view, invited: !!raffleInviteCode(invite), inviterName, chances, friends, totalChances, winChance, ...daily, inviteCode, result: shown, enter, login: auth.login, t: (key, count) => raffleLongformText(locale, key, count), s: (key) => signupRaffleText(locale, key) };
  return <RaffleContext.Provider value={value}>{children}</RaffleContext.Provider>;
}

const passportHref = (locale: AppLocale) => `/passports?locale=${locale}`;
const communityHref = (locale: AppLocale) => `/pages/groups?locale=${locale}`;
/** 응모 버튼: 페이지에서 유일한 분홍 면(primary 1개). 히어로와 모바일 하단 고정 줄이 같은 버튼을 쓴다. 요청 중에는 공통 loading.
 * 응모 뒤에는 누를 수 없는 버튼(비활성 .4, 흰 글자 1.99:1)이 아니라 공통 `FanActionStatus`: 흰 면·잉크 글자·완료 체크(`--color-success`)를 같은 자리·같은 크기로. */
function RaffleEnterAction({ size }: { size?: 'lg' }) {
  const r = useRaffle();
  if (r.entered) return <FanActionStatus size={size} leadingIcon={<FanIcon icon={Check} className={styles.doneCheck} />}>{r.t('entered')}</FanActionStatus>;
  const actionStyle = { variant: "primary", size, fullWidth: true } as const;
  if (!r.ready && !r.signedIn) {
    const query = new URLSearchParams({ locale: r.locale, enter: '1' });
    if (r.inviteCodeForEntry) query.set('invite', r.inviteCodeForEntry);
    const login = new URLSearchParams({ locale: r.locale, returnTo: `/s/raffle?${query}` });
    return <FanAction href={`/login?${login}`} {...actionStyle}>{r.t('enterCta')}</FanAction>;
  }
  return <FanAction type="button" {...actionStyle} loading={r.pending} disabled={!r.ready} onClick={r.enter}>{r.t('enterCta')}</FanAction>;
}

/** 마감까지 남은 시간을 `D-17`과 `21:04:09`로 나눈다. 하루가 안 남으면 `D-DAY`. */
export function raffleCountdown(left: number) {
  const seconds = Math.max(0, Math.floor(left / 1000)), days = Math.floor(seconds / 86400), two = (value: number) => String(value).padStart(2, '0');
  return { day: days > 0 ? `D-${days}` : 'D-DAY', clock: `${two(Math.floor(seconds % 86400 / 3600))}:${two(Math.floor(seconds % 3600 / 60))}:${two(seconds % 60)}`, urgent: days < 1 };
}

/** 살아 있는 신호: 마감까지 남은 시간이 1초마다 바뀐다(고정폭 숫자라 자리가 흔들리지 않는다). 서버가 그린 값에서 시작해 브라우저 시계로 이어 간다. */
export function RaffleCountdown({ hero = false }: { hero?: boolean }) {
  const r = useRaffle();
  const [now, setNow] = useState(r.now);
  useEffect(() => {
    // 서버가 정한 시각(r.now)에서 이 브라우저에서 흐른 시간만큼 이어 간다: 구간(응모 중·기다림·발표 뒤)은 서버 시계로 정하므로 기기 시계가 틀려도 같은 화면 안에서 어긋나지 않는다.
    const opened = Date.now();
    const tick = () => setNow(r.now + (Date.now() - opened));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [r.now]);
  // 응모 중에는 마감까지, 마감 뒤 발표 전에는 결과 발표까지(기다림 구간). 발표 뒤에는 그리지 않는다.
  const target = r.closed ? r.announcesAt : r.closesAt;
  if (r.announced || now > target) return null;
  const left = raffleCountdown(target - now);
  // 보조 기술에는 1초마다 읽히지 않게 마감 문구만 준다.
  // hero: 키 비주얼 안의 큰 남은 시간(대표 2026-11-13 "타임어택"). 남은 시간은 여기에서만 보여 준다.
  const role = hero ? 'figure' : 'strong';
  return <p className={styles.countdown} role="timer" aria-live="off" aria-label={r.closed ? raffleAftercareText(r.locale, 'announce') : r.t('closesAt')} data-urgent={left.urgent} data-size={hero ? 'hero' : undefined} data-raffle-countdown>
    <FanDisplay role={role} optical={hero} aria-hidden="true">{left.day}</FanDisplay><FanDisplay role={role} aria-hidden="true" suppressHydrationWarning>{left.clock}</FanDisplay>
  </p>;
}

/** 소품에 찍는 인쇄 문구(언어와 상관없이 같은 글자). */
const stampPrint = 'ENTERED';

/** 첫 화면의 응모 버튼(광고 착지 2026-11-26: 제목 줄 바로 아래, 390 첫 화면 절반 안). 응모 뒤에는 같은 자리에 완료 표시. 마감 뒤에는 참여 방법 칸이 결과를 맡는다.
 * 하단 고정 줄은 이 칸이 화면에 보이는 동안 숨는다(data-raffle-hero-action). */
export function RaffleHeroEnter() {
  const r = useRaffle();
  if (r.closed) return <RaffleHeroClosed />;
  return <div className={styles.heroEnter} data-raffle-hero-action>
    {/* 초대 링크로 들어온 친구: 누가 초대했는지와 응모하면 그 사람이 받는 것(+3)을 응모 버튼 바로 위에 */}
    {r.invited && !r.entered && <RaffleInvitedBanner />}
    <div className={styles.enterCta}><RaffleEnterAction size="lg" /></div>
    <RaffleInAppGuide />
  </div>;
}

/** 마감 뒤 첫 화면(RAFFLE-AFTERCARE-1129). 기다림(마감~발표): 결과 발표 일시 줄 — 남은 시간은 아래 히어로 카운트다운이 발표 시각까지 센다.
 * 발표 뒤: 응모자에게는 결과 확인(이 화면의 primary 하나), 추첨이 아직 저장되지 않았으면 준비 중 한 줄, 그 밖에는 이 자리에 아무것도 두지 않고 참여 방법 칸이 마감 줄을 맡는다. */
function RaffleHeroClosed() {
  const r = useRaffle();
  if (r.announced) {
    if (r.result) return <div className={styles.heroEnter} data-raffle-hero-action="result"><RaffleResultEntry locale={r.locale} result={r.result} luckyDrawOpen={r.luckyDrawOpen} /></div>;
    // 발표 시각이 지났는데 추첨이 아직 없으면: 홈·MY 의 '결과 확인'으로 들어온 사람에게 빈자리 대신 상태 한 줄
    return r.preparing ? <p className={styles.announceRow} data-raffle-announce="preparing" role="status"><FanDisplay role="lead" optical>{raffleAftercareText(r.locale, 'preparing')}</FanDisplay></p> : null;
  }
  return <p className={styles.announceRow} data-raffle-announce>
    <FanDisplay role="lead" optical>{raffleAftercareText(r.locale, 'announce')}</FanDisplay>
    <FanDisplay role="lead">{raffleAnnounceMoment(r.locale, r.announcesAt)}</FanDisplay>
  </p>;
}

/** 마감 뒤 참여 방법 칸의 '내 응모'(응모한 회원): 응모 완료와 서버가 센 당첨 기회. 응모하지 않은 사람·로그아웃은 마감 줄 한 줄. */
function RaffleMineClosed() {
  const r = useRaffle();
  const a = (key: Parameters<typeof raffleAftercareText>[1], values?: Record<string, string | number>) => raffleAftercareText(r.locale, key, values);
  // 결과 확인(첫 화면)에 마감 줄이 이미 있으면 같은 줄을 한 번 더 쓰지 않는다
  if (!r.entered) return r.result ? null : <FanDisplay role="strong" as="p" className={styles.enterEnded} data-state="closed">{a('ended')}</FanDisplay>;
  return <div className={styles.enterResult} data-state="entered" data-raffle-mine role="status">
    <FanPrintStamp label={stampPrint} className={styles.enterStamp} />
    <p className={styles.enterChances}>
      <FanDisplay role="caption" className={styles.muted}>{r.chances ? a('chances') : a('mine')}</FanDisplay>
      <FanDisplay role="figure-sm">{r.chances ? a('times', { n: r.chances }) : a('entered')}</FanDisplay>
    </p>
  </div>;
}

/** 참여 방법 칸: 두 걸음 · 친구 초대 · 한 줄(1인 1응모 / 내 응모 1회 / 오류와 다시 시도) · 응모 뒤 도장. 응모 버튼은 첫 화면(RaffleHeroEnter). */
export function RaffleEnterBlock() {
  const r = useRaffle();
  if (r.closed) return <RaffleMineClosed />;
  return <div className={styles.enter}>
    {/* 응모 전: 두 걸음 ① 응모 누르기 ② 가입·로그인(끝낸 걸음은 체크) + 친구 초대 카드. 응모한 뒤에는 둘 다 끝났으니 줄이고, 초대는 아래 '오늘 기회 늘리기'의 한 단계로 간다 */}
    {!r.entered && <div className={styles.enterActions}>
      <ol className={styles.steps}>
        <RaffleStep order={1} done={r.entered} label={r.t('stepEnter')} />
        <RaffleStep order={2} done={r.signedIn} label={r.t(r.signedIn ? 'stepLoggedIn' : 'stepLogin')} />
      </ol>
      {/* 응모 바로 아래 친구 초대 카드(사용자 11/25 "토스처럼 눈에 잘 띄게") */}
      <RaffleInviteCard />
    </div>}
    {r.error ? <p className={styles.enterError} role="alert"><FanDisplay role="caption">{r.s('error')}</FanDisplay><FanAction type="button" variant="text" size="sm" onClick={r.enter}>{r.t('retry')}</FanAction></p> : null}
    {/* 응모 뒤의 주인공은 내 당첨 기회 수(서버가 센 값만: 기본 1 + Fan Passport·커뮤니티 + 댓글·출석 + 친구 초대). 도장은 이 칸 안 왼쪽에 40으로 한 번 찍힌다.
     * 값을 받기 전(또는 개발 미리보기)에는 숫자를 지어내지 않고 응모 1회만 말한다 */}
    {r.entered
      ? <div className={styles.enterResult} data-state="entered" role="status">
          <FanPrintStamp label={stampPrint} className={styles.enterStamp} />
          {r.chances
            ? <p className={styles.enterChances} data-raffle-chances><FanDisplay role="caption" className={styles.muted}>{r.t('myChancesLabel')}</FanDisplay><FanDisplay role="figure-sm">{r.t('chancesCount', r.chances)}</FanDisplay></p>
            : <p className={styles.enterStatus} data-state="entered"><FanIcon icon={Ticket} size={16} /><FanDisplay role="caption">{r.t('myEntry')}</FanDisplay></p>}
        </div>
      : <p className={styles.enterStatus}><FanDisplay role="caption">{r.t('flowOnce')}</FanDisplay></p>}
    {r.entered && <RaffleNextStepsBlock />}
  </div>;
}

/** 응모 직후: 오늘 기회 늘리기 3단계 + 내일 다시 오면(연속 출석·열리는 시각·D-day) + 알림 동의. 값은 모두 서버가 센 것이고 없으면 그 줄을 뺀다. */
function RaffleNextStepsBlock() {
  const r = useRaffle();
  const share = useRaffleShare();
  const text = raffleInviteText[r.locale];
  const dday = raffleCountdown(r.closesAt - r.now).day;
  return <RaffleNextSteps locale={r.locale} passport={r.passport} attendedToday={(r.attendedToday ?? 0) > 0} friends={r.friends} streak={r.streak} nextDayAt={r.nextDayAt} daysSinceEntry={r.daysSinceEntry} closesAt={r.closesAt} dday={dday}
    hrefs={{ pick: passportHref(r.locale), attend: communityHref(r.locale) }}
    onStep={step => sendGa4Event('raffle_next_step', { step })}
    invite={{
      onShare: () => share.share(), disabled: !r.ready,
      label: share.copied ? raffleNextStepsText(r.locale, 'copied') : raffleNextStepsText(r.locale, 'inviteDo'),
      status: r.friends ? text.progress.replace('{n}', String(r.friends)).replace('{c}', String(r.friends * 3)) : undefined,
      error: share.failed ? r.s('error') : undefined,
    }}>
    <RaffleEmailConsent locale={r.locale} />
    <WebPushPrompt locale={r.locale} source="raffle" />
  </RaffleNextSteps>;
}

/** 앱 안 브라우저(X·Instagram·Facebook·TikTok·카카오톡 등, 로그인 화면과 같은 판별)에서는 Google 로그인이 막히고 X는 Safari로 넘기기도 무시한다.
 * 비로그인에게 응모 버튼 바로 아래에 필수 안내 한 줄 + 링크 복사(?enter=1이 붙어 브라우저에서 로그인하면 바로 응모된다). */
function RaffleInAppGuide() {
  const r = useRaffle();
  const [inApp, setInApp] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
    setInApp(requiresGoogleBrowserHandoff(navigator.userAgent, standalone));
  }, []);
  if (!r.ready || r.signedIn || r.entered) return null;
  if (!inApp) return <FanDisplay role="caption" as="p" className={styles.signInHint}>{growthSignupCopy[r.locale].hint}</FanDisplay>;
  const href = () => withCarriedTouch(raffleEnterHref(window.location.href));
  // 그림(··· → 브라우저) + 한 줄 + 링크 복사. 글은 13개 언어 모두 직접 쓴 표를 쓴다(래플 긴 문구 표는 ko·en만 있다)
  return <div className={styles.inApp} data-raffle-inapp>
    <InAppBrowserArt />
    <FanDisplay role="body" as="p">{raffleNextStepsText(r.locale, 'inApp')}</FanDisplay>
    <FanAction type="button" variant="secondary" size="sm" onClick={async () => {
      try { await navigator.clipboard.writeText(href()); setCopy('copied'); sendGa4Event('inapp_external_open', { app: embeddedApp(navigator.userAgent), method: 'copy' }); } catch { setCopy('failed'); }
    }}>{copy === 'copied' ? raffleNextStepsText(r.locale, 'copied') : raffleNextStepsText(r.locale, 'copyLink')}</FanAction>
    {copy === 'failed' ? <input className={styles.inAppLink} aria-label={raffleNextStepsText(r.locale, 'copyLink')} readOnly value={href()} onFocus={event => event.currentTarget.select()} /> : null}
  </div>;
}

const RaffleStep = ({ order, done, label }: { order: number; done: boolean; label: string }) => <li data-row="raffle-step" data-done={done || undefined}>
  <FanDisplay role="strong" className={styles.stepMark} aria-hidden="true">{done ? <FanIcon icon={Check} size={16} /> : order}</FanDisplay><FanDisplay role="strong">{label}</FanDisplay>
</li>;

const DoneMark = ({ label }: { label: string }) => <FanDisplay role="caption" as="p" className={styles.doneMark}><FanIcon icon={Check} size={16} className={styles.doneCheck} />{label}</FanDisplay>;

/** 당첨 확률 올리기: 행마다 그 행동으로 가는 버튼 하나. 친구 초대 행은 내 초대 링크를 공유한다. */
export function RaffleBoostAction({ kind }: { kind: 'comment' | 'attend' | 'invite' }) {
  const r = useRaffle();
  const share = useRaffleShare();
  if (r.closed) return null;
  // 내 초대 링크는 로그인해야 생긴다: 비로그인은 로그인으로 보낸다(코드 없는 주소를 '초대 링크'라고 공유하지 않는다)
  if (kind === 'invite') return <FanAction type="button" variant="neutral" size="sm" disabled={!r.ready} onClick={() => share.share()}>{share.failed ? r.t('retry') : share.copied ? raffleInviteText[r.locale].copied : r.t('inviteCta')}</FanAction>;
  return kind === 'attend'
    ? <FanAction href={communityHref(r.locale)} variant="neutral" size="sm">{r.t('checkIn')}</FanAction>
    : <FanAction href={`/?locale=${r.locale}`} variant="neutral" size="sm">{r.t('findPosts')}</FanAction>;
}

/** 당첨 확률 식(대표 2026-11-13 "투명하게"): 식은 늘 보이고, 응모한 회원에게는 서버가 추첨 방식대로 센 지금 확률과 내 기회·전체 기회를 붙인다. 값이 없으면 숫자를 지어내지 않는다. */
export function RaffleOdds() {
  const r = useRaffle();
  return <div className={styles.odds} data-raffle-odds>
    <FanDisplay role="caption" as="p">{r.t('oddsRule')}</FanDisplay>
    {r.entered && r.chances && r.totalChances && r.winChance !== undefined ? <FanDisplay role="caption" as="p" className={styles.oddsMine} data-raffle-odds-mine>{raffleOddsText(r.locale, r.winChance, r.chances, r.totalChances)}</FanDisplay> : null}
  </div>;
}

/** Fan Passport · 커뮤니티 행동 버튼. 끝냈으면 '완료' 표시. short: 행 이름이 바로 옆에 있는 당첨 확률 올리기 행에서는 '받기'/'가입'만(390에서 이름·+1·버튼이 한 줄). */
export function RaffleMoreAction({ kind, short = false }: { kind: 'passport' | 'community'; short?: boolean }) {
  const r = useRaffle();
  if (kind === 'passport' ? r.passport : r.community) return <DoneMark label={r.t('done')} />;
  return kind === 'passport'
    ? <FanAction href={passportHref(r.locale)} variant="neutral" size="sm">{short ? r.t('getShort') : r.s('passport')}</FanAction>
    : <FanAction href={communityHref(r.locale)} variant="neutral" size="sm">{short ? r.t('joinShort') : r.s('community')}</FanAction>;
}

/** 하단 고정 줄(모든 폭): 응모 전에는 응모(primary), 응모 뒤에는 출석(neutral). 마감 후에는 숨긴다. */
export function RaffleStickyCta() {
  const r = useRaffle();
  // 참여 방법 칸의 같은 응모 버튼이 화면에 보이는 동안에는 숨겨 분홍 버튼이 두 개 겹쳐 보이지 않게 한다.
  const [inlineInView, setInlineInView] = useState(true);
  useEffect(() => {
    const target = document.querySelector('[data-raffle-hero-action]');
    if (!target || typeof IntersectionObserver === 'undefined') { setInlineInView(false); return; }
    const observer = new IntersectionObserver(([entry]) => setInlineInView(Boolean(entry?.isIntersecting)));
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  const barRef = useRef<HTMLDivElement>(null);
  useStickyBarClearance(barRef, !r.closed);
  if (r.closed) return null;
  const hidden = inlineInView;
  return <div ref={barRef} className={styles.sticky} data-hidden={hidden} aria-hidden={hidden || undefined} inert={hidden || undefined}>
    <div className={styles.stickyRow}>
      <div className={styles.stickyCta}>{r.entered
        ? <FanAction href={communityHref(r.locale)} variant="neutral" fullWidth>{r.t('checkIn')}</FanAction>
        : <RaffleEnterAction />}</div>
    </div>
  </div>;
}

/** 개인 초대 링크만 전달한다. 공유 시트가 없는 브라우저는 주소를 복사한다. */
function useRaffleShare() {
  const r = useRaffle();
  const { getAccessToken } = useByUsAuth();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  async function share(copyOnly = false) {
    if (!r.signedIn) { r.login(); return; }
    setCopied(false);
    setFailed(false);
    try {
      const code = r.inviteCode ?? raffleInviteCode((await communityStampAction(getAccessToken, 'invite-code', {}, value => communityInviteSchema.parse(value))).code);
      if (!code) throw new Error('invite code unavailable');
      const url = `${location.origin}${raffleShareHref(code)}`;
      if (!copyOnly && navigator.share) { await navigator.share({ title: r.s('title'), text: raffleInviteText[r.locale].message, url }); return; }
      await navigator.clipboard.writeText(url); setCopied(true);
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setFailed(true);
    }
  }
  return { share, copied, failed };
}

/** 초대 링크로 들어온 친구에게: '○○님이 초대했어요' + 가입하고 응모하면 그 사람이 +3을 받는다(초대받은 사람의 보너스는 없다: 서버 규칙 20261224050000). */
function RaffleInvitedBanner() {
  const r = useRaffle();
  const text = raffleInviteText[r.locale];
  const name = r.inviterName;
  return <div className={styles.invited} data-raffle-invited={name ? 'named' : 'friend'}>
    <FanActivityStamp kind="invite" size="sm" />
    <p className={styles.invitedText}>
      <FanDisplay role="strong">{name ? text.invitedBy.replace('{name}', name) : text.invitedFriend}</FanDisplay>
      <FanDisplay role="caption" className={styles.muted}>{name ? text.invitedByBody.replace('{name}', name) : text.invitedFriendBody}</FanDisplay>
    </p>
  </div>;
}

/** 친구 초대 카드: 혜택 한 줄(큰 글자) · 조건 한 줄 · 내 초대 현황 · 큰 버튼 하나(공유 시트, 없으면 복사) · 링크 복사. */
export function RaffleInviteCard() {
  const r = useRaffle();
  const { share, copied, failed } = useRaffleShare();
  const text = raffleInviteText[r.locale];
  if (r.closed) return null;
  return <FanSurface as="div" className={styles.invite} data-raffle-invite>
    <FanHeading as="h3"><FanDisplay role="title" className={styles.inviteHeadline}>{text.headline}</FanDisplay></FanHeading>
    <FanDisplay role="caption" as="p" className={styles.muted}>{text.rule}</FanDisplay>
    <RaffleInviteStatus />
    <div className={styles.inviteActions}>
      <FanAction type="button" variant={r.entered ? 'primary' : 'secondary'} fullWidth disabled={!r.ready} leadingIcon={<FanIcon icon={Share2} />} onClick={() => share()}>{text.cta}</FanAction>
      <FanAction type="button" variant="text" size="sm" disabled={!r.ready} leadingIcon={<FanIcon icon={copied ? Check : Link2} className={copied ? styles.doneCheck : undefined} />} onClick={() => share(true)}>{copied ? text.copied : text.copy}</FanAction>
    </div>
    {failed && <p className={styles.inviteError} role="alert"><FanDisplay role="caption">{r.s('error')}</FanDisplay></p>}
    {copied && <span className={styles.srOnly} role="status">{text.copied}</span>}
  </FanSurface>;
}

/** 내 초대 현황(로그인했을 때만, 서버 값): 0명은 초대 도장 그림 + 한 줄, 1명 이상은 'N명 참여 · +3N회'. 값을 받기 전에는 그리지 않는다. */
function RaffleInviteStatus() {
  const r = useRaffle();
  if (!r.signedIn || r.friends === undefined) return null;
  const text = raffleInviteText[r.locale];
  return <p className={styles.inviteStatus} data-raffle-friends={r.friends}>
    <FanActivityStamp kind="invite" size="sm" />
    {r.friends > 0
      ? <FanDisplay role="strong">{text.progress.replace('{n}', String(r.friends)).replace('{c}', String(r.friends * 3))}</FanDisplay>
      : <FanDisplay role="caption" className={styles.muted}>{text.empty}</FanDisplay>}
  </p>;
}
