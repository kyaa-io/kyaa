"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { ChevronLeft, Star } from "@/components/fan-ui/fan-icons";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanText } from "@/components/fan-ui/fan-text";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { ANDONG_COURSE, cardCount, COURSE_SECTIONS } from "@/features/chemi/games/content-course";
import { ChemiSoundButton } from "@/features/chemi/ui/chemi-sound-button";
import { useEntryBackstop } from "@/features/chemi/ui/entry-backstop";
import { ExtraPlayDialog } from "@/features/chemi/ui/extra-play-dialog";
import { getExtraPlayCopy } from "@/features/chemi/ui/extra-play-copy";
import { GROUP_WALLET_CHANGED_EVENT } from "@/features/groups/ui/wallet-events";
import type { AppLocale } from "@/i18n/locales";
import { fill, getRunCopy } from "../copy";
import { loadArt } from "../render";
import { Ranking, Scene, type Character, type Rank } from "../shared";
import { createSound } from "../sound";
import { Track, type CourseCheckpoint, type CourseView, type RunStats, type Submission, type Ticket } from "../track";
import { useSoundBlocked } from "../use-sound-blocked";
import runStyles from "../run.module.css";
import { coursePlaces, fillCourse, getCourseCopy } from "./course-copy";
import { cardArt, clock, COURSE_ID, COURSE_STAMP, COURSE_STAMP_GOLD, GUEST_KEEP_MS, GUEST_KEY, SECTIONS, sceneLink, streetArt } from "./course-data";
import { StopPanel } from "./stop-panel";
import { CourseResultActions } from "./result-actions";
import styles from "./course.module.css";
import { useResultBack } from "../../use-result-back";
import { MileageAmount, MileageText } from "@/components/fan-ui/mileage-amount";

const API = "/api/chemi/course";
const CHARACTER: Character = "elina";
const GUEST_STOP = ANDONG_COURSE.sections[1].endTick;

type Stage = "intro" | "run" | "result";
type Stamp = { stars: number; gold: boolean; rewarded: number } | null;
type Open = { rewardEndsAt: string; rewardOpen: boolean; mileage: number; reward: boolean };
type Lobby = { sound: boolean; freeRemaining: number; extraCost: number; extraRemaining?: number | null; points: number; rewardOpen: boolean; stamp: Stamp; open: Open };
type CourseResult = { score: number; cleared: boolean; stars: number; cards: number; firstClear: boolean; gold: boolean; reward: number; weekPlace: number | null; stamped: boolean };
type Period = "week" | "all";
type Saved = CourseCheckpoint & { at: number };

class RequestError extends Error {
  constructor(readonly status: number, code: string) { super(code); }
}

function readSaved(): Saved | null {
  try {
    const value = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "null") as Saved | null;
    if (value && Date.now() - value.at < GUEST_KEEP_MS && value.ticks === GUEST_STOP) return value;
    localStorage.removeItem(GUEST_KEY);
  } catch { /* Storage can be unavailable; the guest simply starts over after signing in. */ }
  return null;
}
const writeSaved = (recording: CourseCheckpoint) => {
  try { localStorage.setItem(GUEST_KEY, JSON.stringify({ ...recording, at: Date.now() })); } catch { /* see readSaved */ }
};
const clearSaved = () => { try { localStorage.removeItem(GUEST_KEY); } catch { /* see readSaved */ } };

export function CourseScreen({ locale }: { locale: AppLocale }) {
  const auth = useByUsAuth();
  useEntryBackstop(`/chemi/games/run?locale=${encodeURIComponent(locale)}`);
  return <Session key={auth.user?.id ?? "guest"} locale={locale} auth={auth} />;
}

function daysLeft(endsAt: string) {
  return Math.max(1, Math.ceil((Date.parse(endsAt) - Date.now()) / 86_400_000));
}

function Session({ locale, auth }: { locale: AppLocale; auth: ReturnType<typeof useByUsAuth> }) {
  const copy = useMemo(() => getCourseCopy(locale), [locale]);
  const places = useMemo(() => coursePlaces(locale), [locale]);
  const [open, setOpen] = useState<Open>();
  const [lobby, setLobby] = useState<Lobby>();
  const [ranks, setRanks] = useState<Partial<Record<Period, Rank[]>>>({});
  const [period, setPeriod] = useState<Period>("week");
  const [stage, setStage] = useState<Stage>("intro");
  const [ticket, setTicket] = useState<Ticket>();
  const [prefix, setPrefix] = useState<{ inputs: Submission["inputs"]; ticks: number }>();
  const [section, setSection] = useState(0);
  const [cardMask, setCardMask] = useState(0);
  const [stats, setStats] = useState<RunStats>();
  const [result, setResult] = useState<CourseResult>();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [stopped, setStopped] = useState(false);
  const [failed, setFailed] = useState<"load" | "start" | "finish" | null>(null);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [pauseRequest, setPauseRequest] = useState(0);
  const [rerun, setRerun] = useState(false);
  const runNo = useRef(0);
  const pending = useRef<{ key: string; extra: boolean; cost?: number } | null>(null);
  const starting = useRef(false);
  const submission = useRef<Submission | null>(null);
  const autoResumed = useRef(false);
  const getter = useRef(auth.getAccessToken);
  useEffect(() => { getter.current = auth.getAccessToken; });
  const runCopy = useMemo(() => getRunCopy(locale, lobby?.extraCost, CHARACTER), [locale, lobby?.extraCost]);
  const sound = useMemo(() => createSound(), []);
  const soundBlocked = useSoundBlocked(sound, soundOn);
  const names: Record<Character, string> = { changha: runCopy.changha, elina: runCopy.elina, yuna: runCopy.yuna };
  const number = new Intl.NumberFormat(locale);

  const call = useCallback(async <T,>(body: object, member = false): Promise<T> => {
    const token = member ? await getter.current() : null;
    const response = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new RequestError(response.status, String(data?.error ?? response.status));
    }
    return response.json();
  }, []);

  const loadRanks = useCallback(() => Promise.all((["week", "all"] as const).map((value) =>
    call<{ ranking: Rank[] }>({ action: "ranking", course: COURSE_ID, period: value }, auth.authenticated)
      .then((data) => setRanks((now) => ({ ...now, [value]: data.ranking }))))), [auth.authenticated, call]);
  const load = useCallback(async (clearError = true) => {
    if (!auth.ready) return;
    if (clearError) setFailed(null);
    try {
      const ranking = loadRanks();
      if (auth.authenticated) {
        const data = await call<Lobby>({ action: "lobby", course: COURSE_ID }, true);
        setLobby(data);
        setOpen(data.open);
        setSoundOn(data.sound);
        sound.set(data.sound);
      } else setOpen(await call<Open>({ action: "open", course: COURSE_ID }));
      await ranking;
    } catch {
      setFailed("load");
    }
  }, [auth.ready, auth.authenticated, call, loadRanks, sound]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setSaved(readSaved()); }, []);
  useEffect(() => {
    document.addEventListener("visibilitychange", sound.visibility);
    return () => { document.removeEventListener("visibilitychange", sound.visibility); sound.close(); };
  }, [sound]);
  useEffect(() => { if (stage !== "run") sound.music(CHARACTER, stage === "result" ? "result" : "run"); }, [sound, stage]);
  useEffect(() => { void loadArt(CHARACTER).catch(() => {}); }, []);
  useEffect(() => {
    if (stage !== "run") return;
    if (!history.state?.runGuard) history.pushState({ ...history.state, runGuard: true }, "", location.href);
    const back = () => {
      history.pushState({ ...history.state, runGuard: true }, "", location.href);
      setPauseRequest((value) => value + 1);
    };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [stage]);

  useResultBack(stage === "result", busy && !result, () => { setTicket(undefined); setStage("intro"); }, "runGuard");

  const free = lobby?.freeRemaining ?? 0;
  const member = auth.authenticated;
  const rewardOpen = member ? Boolean(lobby?.rewardOpen) : Boolean(open?.rewardOpen);
  // 무료 판을 다 썼고 추가 판도 더 살 수 없는 상태(이전 약관의 하루 상한).
  const spent = Boolean(member && lobby && free <= 0 && !lobby.extraCost);
  const spentLine = lobby?.extraRemaining === 0 ? getExtraPlayCopy(locale).allUsed : runCopy.done;

  function resetRun() {
    setStats(undefined); setResult(undefined); setCardMask(0); setSection(0); setStopped(false); setFailed(null);
    submission.current = null;
  }
  function startGuest() {
    runNo.current += 1;
    resetRun();
    setPrefix(undefined);
    setTicket({ playId: `guest-${runNo.current}`, seed: ANDONG_COURSE.seed, trial: true });
    setRerun(stage === "run");
    setStage("run");
  }
  async function begin(paid = false) {
    if (!member) return startGuest();
    if (busy || starting.current || !lobby) return;
    if (!pending.current) pending.current = { key: crypto.randomUUID(), extra: paid, cost: paid ? lobby.extraCost : undefined };
    let start = pending.current;
    let resume = saved;
    starting.current = true;
    setBusy(true);
    setFailed(null);
    setPaying(false);
    const request = () => call<Ticket & { issuedAt: string }>({
      action: "start", course: COURSE_ID, key: start.key, extra: start.extra, expectedCost: start.cost,
      prefix: resume ? { inputs: resume.inputs, ticks: resume.ticks, score: resume.score, elapsed: resume.elapsed } : undefined,
    }, true);
    try {
      let issued: Ticket & { issuedAt: string };
      try {
        issued = await request();
      } catch (error) {
        if (!(resume && error instanceof RequestError && error.status === 422)) throw error;
        // A stored guest run that no longer replays is dropped and this press starts from the beginning
        // (a new key, since the key is bound to the dropped prefix).
        clearSaved(); setSaved(null);
        resume = null;
        start = pending.current = { ...start, key: crypto.randomUUID() };
        issued = await request();
      }
      if (!issued?.playId || !issued.issuedAt) throw new Error("Invalid course ticket");
      pending.current = null;
      resetRun();
      runNo.current += 1;
      setLobby((now) => now && { ...now, freeRemaining: Math.max(0, now.freeRemaining - (start.extra ? 0 : 1)), points: now.points - (start.cost ?? 0) });
      setPrefix(resume ? { inputs: resume.inputs, ticks: resume.ticks } : undefined);
      setTicket({ ...issued, spentPoints: start.cost });
      if (resume) { clearSaved(); setSaved(null); }
      setRerun(stage === "result");
      setStage("run");
      if (start.extra) window.dispatchEvent(new Event(GROUP_WALLET_CHANGED_EVENT));
    } catch (error) {
      // CHEMI_LIMIT(상한·값 바뀜)은 다시 읽은 로비가 이유를 보인다.
      setFailed(error instanceof RequestError && error.message === "CHEMI_LIMIT" ? null : "start");
      if (error instanceof RequestError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        pending.current = null;
        // Keep the error line: reloading the lobby must not wipe why the press did not start a run.
        void load(false);
      }
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }
  // Back from the login round trip with a stored guest run: pick up where it stopped.
  useEffect(() => {
    if (!member || !lobby || !saved || autoResumed.current || stage !== "intro") return;
    autoResumed.current = true;
    if (lobby.freeRemaining > 0) void begin();
    else if (lobby.extraCost > 0) setPaying(true);
  });

  async function finish(body: Submission, played?: RunStats) {
    if (played) setStats(played);
    setStage("result");
    if (!member || ticket?.trial) {
      setResult({ score: body.score, cleared: false, stars: 0, cards: cardCount(played?.cards ?? 0), firstClear: false, gold: false, reward: 0, weekPlace: null, stamped: false });
      return;
    }
    submission.current = body;
    setBusy(true);
    setFailed(null);
    try {
      setResult(await call<CourseResult>({ action: "finish", playId: body.playId, inputs: body.inputs, ticks: body.ticks, score: body.score }, true));
      submission.current = null;
      window.dispatchEvent(new Event(GROUP_WALLET_CHANGED_EVENT));
      await load();
    } catch {
      setFailed("finish");
    } finally {
      setBusy(false);
    }
  }
  function toggleSound() {
    sound.unlock();
    const next = !soundOn;
    setSoundOn(next);
    sound.set(next);
    sound.play("note");
  }
  function back() {
    if (stage === "run") setPauseRequest((value) => value + 1);
    else if (stage === "result") { setTicket(undefined); setStage("intro"); }
    else location.assign(`/chemi/games/run?locale=${encodeURIComponent(locale)}`);
  }
  function again() {
    if (!member) return auth.login();
    if (free > 0) void begin();
    else setPaying(true);
  }
  function onCheckpoint(recording: CourseCheckpoint) {
    writeSaved(recording);
    setSaved({ ...recording, at: Date.now() });
    setStopped(true);
  }

  const view: CourseView = {
    title: copy.title, places, streets: SECTIONS.map((_, index) => streetArt(index)), progress: `${Math.min(section + 1, COURSE_SECTIONS)} / ${COURSE_SECTIONS}`,
    prefix, stopAt: !member || ticket?.trial ? GUEST_STOP : undefined, onCheckpoint, onSection: setSection, onCards: setCardMask,
    readyTitle: prefix ? copy.resumeTitle : fill(copy.ready, { title: copy.title }),
    goLabel: prefix ? copy.resumeGo : runCopy.go,
    panel: <ScenePanel copy={copy} places={places} locale={locale} section={section} mask={cardMask} />,
    stopSlot: stopped ? <StopPanel copy={copy} onLogin={() => auth.login()} onAgain={startGuest} /> : undefined,
  };

  if (stage === "run" && ticket) return <main data-chemi-run="" className={runStyles.shell} lang={locale} data-stage="run">
    <Track character={CHARACTER} key={`${ticket.playId}`} ticket={ticket} copy={runCopy} locale={locale} name={names[CHARACTER]} sound={sound} soundOn={soundOn}
      soundBlocked={soundBlocked} onToggleSound={toggleSound} pauseRequest={pauseRequest} rerun={rerun} course={view}
      onFinish={(body, played) => void finish(body, played)} />
  </main>;

  const stamp = lobby?.stamp ?? null;
  const rows = ranks[period];
  const rankCopy = { ...runCopy, ranking: period === "week" ? runCopy.ranking : copy.rankAllTitle };
  const retry = failed && <div className={runStyles.error} role="alert">
    <FanText role="meta">{failed === "start" ? `${runCopy.go} · ${runCopy.error}` : runCopy.error}</FanText>
    <FanAction size="sm" disabled={busy} onClick={() => failed === "finish" && submission.current ? void finish(submission.current) : failed === "start" ? again() : void load()}>{runCopy.retry}</FanAction>
  </div>;
  const ranking = <div className={styles.rankBox}>
    <FanTabs variant="segment" label={copy.rankAllTitle} current={period} items={[
      { key: "week", label: copy.rankWeek, onSelect: () => setPeriod("week") },
      { key: "all", label: copy.rankAll, onSelect: () => setPeriod("all") }]} />
    <Ranking lobby rows={rows ?? []} loaded={Boolean(rows)} loading={!rows && !failed} copy={rankCopy} locale={locale} names={names} near />
  </div>;

  return <main data-chemi-run="" className={runStyles.shell} lang={locale} data-stage={stage}>
    <header className={runStyles.nav}>
      <FanIconButton aria-label={runCopy.back} onClick={back}><FanIcon icon={ChevronLeft} /></FanIconButton>
      <FanText as="p" role="item">{runCopy.title}</FanText>
      <ChemiSoundButton locale={locale} label={runCopy.sound} enabled={soundOn} blocked={soundBlocked} onToggle={toggleSound} onRetry={sound.unlock} />
    </header>
    {stage === "intro" && <div className={styles.intro}>
      <div className={styles.hero}><Scene character={CHARACTER} pose="ready" floor={40} street={streetArt(0)} label={`${names[CHARACTER]} · ${copy.title}`} /></div>
      <div className={styles.info}>
        <FanText role="label" className={styles.kicker}>{copy.kind} / {fillCourse(copy.sections, { n: COURSE_SECTIONS })}</FanText>
        <FanHeading as="h1">{copy.title}</FanHeading>
        <FanText role="meta">{[names.elina, names.yuna, names.changha].join(" · ")}</FanText>
        {stamp ? <div className={styles.owned}>
          <img src={COURSE_STAMP} alt="" />
          <FanText role="item">{fillCourse(copy.stampName, { title: copy.title })}</FanText>
        </div> : <>
          <FanText role="item">{fillCourse(copy.free, { n: member ? free : 3 })}</FanText>
          {rewardOpen && open && <FanText role="meta">{open.reward
            ? <MileageText template={copy.reward} locale={locale} amounts={{ m: { value: open.mileage, kind: "earn" } }} values={{ d: daysLeft(open.rewardEndsAt) }} />
            : fillCourse(copy.stampOnly, { d: daysLeft(open.rewardEndsAt) })}</FanText>}
        </>}
        {stamp && <FanText role="item">{fillCourse(copy.free, { n: free })}</FanText>}
        {retry}
        {spent ? <FanText as="p" role="item">{spentLine}</FanText> : <FanAction variant="primary" fullWidth disabled={!auth.ready || busy || (member && !lobby)} onClick={() => member && free <= 0 ? setPaying(true) : void begin()}>
          {member && saved ? copy.resumeGo : member && free <= 0 && lobby ? <MileageText template={copy.extra} locale={locale} amounts={{ cost: { value: lobby.extraCost } }} /> : copy.start}
        </FanAction>}
      </div>
      <SectionList copy={copy} places={places} locale={locale} />
      {ranking}
    </div>}
    {stage === "result" && <div className={runStyles.result}>
      <div className={runStyles.resultMain}>
        <ResultView copy={copy} runCopy={runCopy} locale={locale} stats={stats} result={result} number={number} member={member} />
        {retry}
        {result && <CourseResultActions busy={busy} onAgain={again} title={runCopy.title} locale={locale} spentLine={spent ? spentLine : undefined}
          label={!member ? runCopy.login : free > 0 ? fill(copy.againLeft, { n: free }) : lobby ? <MileageText template={copy.extra} locale={locale} amounts={{ cost: { value: lobby.extraCost } }} /> : copy.again} />}
      </div>
      {ranking}
    </div>}
    <ExtraPlayDialog open={paying} onOpenChange={setPaying} onConfirm={() => void begin(true)}
      busy={busy} locale={locale} points={lobby?.points} cost={lobby?.extraCost ?? 0} extraRemaining={lobby?.extraRemaining ?? undefined} />
  </main>;
}

function ScenePanel({ copy, places, locale, section, mask }: { copy: ReturnType<typeof getCourseCopy>; places: readonly string[]; locale: string; section: number; mask: number }) {
  const original = SECTIONS[section].ko;
  return <div className={styles.panel}>
    <div className={styles.placeLine}>
      <FanHeading as="h2">{places[section]}</FanHeading>
      <FanText role="meta">{locale !== "ko" ? `${original} · ` : ""}{clock(SECTIONS[section].seconds)}</FanText>
    </div>
    <ul className={styles.cards} aria-label={copy.card}>
      {SECTIONS.map((item, index) => <li data-row="" key={item.ko} data-got={Boolean(mask & (1 << index))} data-now={index === section}>
        <img src={cardArt(index)} alt={(mask & (1 << index)) ? item.ko : ""} />
      </li>)}
    </ul>
  </div>;
}

function SectionList({ copy, places, locale }: { copy: ReturnType<typeof getCourseCopy>; places: readonly string[]; locale: string }) {
  return <ol className={styles.sections} aria-label={fillCourse(copy.sections, { n: COURSE_SECTIONS })}>
    {SECTIONS.map((item, index) => <li data-row="" key={item.ko}>
      <FanText role="label" className={styles.step}>{index + 1}</FanText>
      <span className={styles.sectionName}>
        <FanText role="item">{item.ko}</FanText>
        {locale !== "ko" && <FanText role="meta">{places[index]}</FanText>}
      </span>
      <FanAction variant="text" size="sm" href={sceneLink(index)} external target="_blank" rel="noopener noreferrer">{clock(item.seconds)}</FanAction>
    </li>)}
  </ol>;
}

function ResultView({ copy, runCopy, locale, stats, result, number, member }: {
  copy: ReturnType<typeof getCourseCopy>; runCopy: ReturnType<typeof getRunCopy>; locale: string; stats?: RunStats; result?: CourseResult;
  number: Intl.NumberFormat; member: boolean;
}) {
  const cleared = Boolean(result?.cleared);
  const mask = stats?.cards ?? 0;
  const cards = result ? result.cards : cardCount(mask);
  return <div className={styles.summary}>
    {cleared && result?.stamped && <div className={styles.stamp}>
      <img src={result.gold ? COURSE_STAMP_GOLD : COURSE_STAMP} alt={fillCourse(copy.stampName, { title: copy.title })} />
    </div>}
    <div className={styles.summaryText}>
      {cleared && result?.firstClear && <FanText role="label" className={styles.kicker}>{copy.kicker}</FanText>}
      <FanHeading as="h1">{cleared ? fillCourse(copy.cleared, { title: copy.title }) : fillCourse(copy.failTitle, { n: sectionOf(stats) })}</FanHeading>
    </div>
    <dl className={runStyles.lines}>
      {cleared && result?.stamped && <div>
        <FanText as="dt" role="meta">{result.gold ? copy.gold : fillCourse(copy.stampName, { title: copy.title })}</FanText>
        <dd>{result.reward > 0 && <FanText role="item" className={runStyles.gain}><MileageAmount value={result.reward} locale={locale} kind="earn" /></FanText>}</dd>
      </div>}
      {cleared && <div>
        <FanText as="dt" role="meta">{fillCourse(copy.stars, { n: result?.stars ?? 0 })}</FanText>
        <dd><span className={styles.stars} role="img" aria-label={fillCourse(copy.stars, { n: result?.stars ?? 0 })}>
          {[1, 2, 3].map((n) => <FanIcon key={n} icon={Star} filled={n <= (result?.stars ?? 0)} />)}
        </span></dd>
      </div>}
      <div>
        <FanText as="dt" role="meta">{fillCourse(copy.cards, { n: cards })}</FanText>
        <dd><FanText role="item">{fill(runCopy.points, { n: number.format(result?.score ?? stats?.score ?? 0) })}</FanText></dd>
      </div>
      {member && result?.weekPlace && <div>
        <FanText as="dt" role="meta">{runCopy.weekRank}</FanText>
        <dd><FanText role="item">{fill(runCopy.place, { n: result.weekPlace })}</FanText></dd>
      </div>}
    </dl>
    <ul className={styles.cards} aria-label={copy.card}>
      {SECTIONS.map((item, index) => {
        const got = Boolean(mask & (1 << index));
        return <li data-row="" key={item.ko} data-got={got}>
          {got ? <a href={sceneLink(index)} target="_blank" rel="noopener noreferrer" aria-label={`${copy.watch} ${clock(item.seconds)}`}><img src={cardArt(index)} alt="" /></a> : <img src={cardArt(index)} alt="" />}
        </li>;
      })}
    </ul>
  </div>;
}

function sectionOf(stats?: RunStats) {
  return Math.min(COURSE_SECTIONS, Math.max(1, stats?.section ?? 1));
}
