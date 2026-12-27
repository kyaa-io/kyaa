"use client";

import { sajuTerms } from "../saju/terms-i18n";
import { tenGods, elements } from "../saju/chart";
import koManse from "./manse.ko.json";
import { FanValueBar } from "@/components/fan-ui/fan-value-bar";
import { CheckLabel } from "@/features/chemi/ui/frame/birth-fields";
import { contextLabels, questionContext, questionContextCopy, type ContextValue } from "@/features/chemi/domain/question-context";
import { FanSheet } from "@/components/fan-ui/fan-dialog";
import { askExamples, type AskTopic } from "@/features/chemi/ask/lines";
import { FortuneManse } from "./manse";
import { FortuneHero } from "./hero";
import { exitFortune } from "./exit";
import { AffinityBadge } from "@/features/chemi/ui/affinity-badge";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import { ReadingText } from "@/features/chemi/i18n/reading-ui";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { ChevronDown, ChevronLeft, CircleAlert, ChevronRight, LockKeyhole } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanDisclosure } from "@/components/fan-ui/fan-collapsible";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanAvatarRail } from "@/components/fan-ui/fan-avatar-rail";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanAction } from "@/components/fan-ui/fan-action";
import {
  FanSkeleton,
  FanSkeletonRows,
  FanSkeletonStatus,
} from "@/components/fan-ui/fan-skeleton";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { celebrateReward } from "@/components/fan-ui/reward-celebration";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import type { AppLocale } from "@/i18n/locales";
import { ResultLoop } from "@/features/chemi/ui/result/result-loop";
import { useMobileResultAction, ResultActions, ShareSheet, type ShareVia } from "@/features/chemi/ui/result/result-actions";
import { ShareLanding } from "@/features/chemi/ui/result/share-landing";
import { completeShare } from "@/features/chemi/ui/complete-share";
import { CHEMI_PASSPORT_DAILY_POINTS } from "@/features/chemi/domain/reward";
import { ReadingBasisRows } from "@/features/chemi/ui/result/reading-depth";
import { DaypartNote, DAYPARTS, useOpenDayparts } from "@/features/chemi/ui/result/daypart-note";
import { sendGa4EventSoon } from "@/features/analytics/client/ga4-client";
import { daypartKey, daypartLine } from "./daypart-copy";
import { flowKey, gradeKey, luckValue, periodKey } from "./deep/copy";
import { englishFortuneBasis, englishFortuneFlow, englishFortuneVoice, englishHeadline, englishSpirits, englishStages } from "./result.en";
import { fortuneBasis, fortuneFieldDetail, fortuneFlow, localizedFieldBasis } from "./depth";
import { localizedFieldNote } from "./more";
import { SaveResultImage } from "@/features/chemi/ui/result/save-result-image";
import { fortuneCharacters, fortuneTalkLine, type FortuneCharacterId } from "./lines";
import { parseNewFortune, todayKst, type FortuneReading as Reading } from "./reading";
import {
  band,
  dayHeadline,
  kstDate,
  kstDayStart,
  kstWeekday,
  localizedDayPillar,
  periodHours,
  periodLine,
  stageLine,
  spiritNotes,
  spiritLine,
  stageNotes,
} from "./result-copy";
import { DatePurchase } from "./date-purchase";
import { dayCardKind } from "./deep/copy";
import deep from "./deep/deep.module.css";
import { deepHref } from "./deep/screen";
import styles from "./result.module.css";
import { useChemiFeatures } from "@/features/chemi/domain/features";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { MileageText } from "@/components/fan-ui/mileage-amount";

const topics = { work: "work", money: "money", love: "love", rest: "free", people: "people" } as const;
type Field = keyof typeof topics;

const premiumExamplesKo: Record<Field, readonly string[]> = {
  work: ["이번 달 일을 바꿔도 될까?", "시험이나 마감 앞두고 뭘 챙길까?", "윗사람과 어떻게 이야기할까?"],
  money: ["이번 달 큰 지출 괜찮을까?", "돈의 흐름이 좋은 때는 언제일까?", "부업을 시작하기 전에 뭘 살필까?"],
  love: ["먼저 연락해도 될까?", "지금 만나는 사람과 어떤 점을 살필까?", "새 인연을 만나려면 뭘 돌아볼까?"],
  rest: ["이번 주 힘을 어디에 아낄까?", "쉬기 좋은 날은 언제일까?", "잠들기 전 어떻게 쉬어 볼까?"],
  people: ["이 사람과 어느 정도 거리를 둘까?", "다툰 친구에게 어떻게 말을 걸까?", "새 모임에서 어떻게 어울릴까?"],
};

export function FortuneResult({
  locale,
  from,
  initial,
  pending = false,
  backHref,
  onAsk: askHandler,
  onFieldAsk,
  onCharacter,
  character = "changha",
  paidPreview = false,
  focus = null,
}: {
  /** 대화에서 두 번째 선택지로 고른 이야기. 그 칸(덕질 풀이·오늘의 행운)을 펼친 채로 연다. */
  focus?: "work" | "luck" | null;
  /** 결제 연결 전에는 DEV 시험 모드에서만 날짜 지정(포인트)을 보인다. */
  paidPreview?: boolean;
  character?: FortuneCharacterId;
  locale: AppLocale;
  from?: string;
  /** 뒤로 가기를 눌렀을 때 갈 곳. 기본은 케미 탭. */
  backHref?: string;
  /** 대화 장면에서 이미 받은 결과. 있으면 다시 요청하지 않는다. */
  initial?: Reading;
  /** 저장된 결과를 불러오는 중. 요청은 부른 쪽이 하고, 여기서는 불러오는 모양만 그린다. */
  pending?: boolean;
  /** 내 풀이를 볼 때만 준다: 주 버튼이 이 결과로 질문하기가 된다. */
  onAsk?: () => void;
  onFieldAsk?: (topic: AskTopic, question: string, useContext: boolean, contextLabel?: string) => void;
  /** 내 풀이를 볼 때만 준다: 위 최애 줄에서 고른 최애로 같은 화면 안에서 바꾼다. 없으면 링크로 간다. */
  onCharacter?: (id: FortuneCharacterId) => void;
}) {
  const uiText = useReadingCopy();
  const mobileAction = useMobileResultAction();
  const onAsk = useChemiFeatures().ask ? askHandler : undefined;
  const { ready, authenticated, user, getAccessToken, login } = useByUsAuth();
  const [attempt, retry] = useState(0);
  const [reading, setReading] = useState<Reading>();
  const celebratedReading = useRef<string | null>(null);
  const [points, setPoints] = useState(0);
  const [status, setStatus] = useState("loading");
  const [sharing, setSharing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  /** 오늘 이 최애의 3P 가 패스포트가 없어 보류됐는지(chemi_rewards_today.pending). */
  const [passportPending, setPassportPending] = useState(false);
  /** 남은 질문 수. 못 읽었으면 null 이고 배지를 그리지 않는다. */
  const [questionField, setQuestionField] = useState<Field | null>(null);
  const [contextValue, setContextValue] = useState<ContextValue | "">("");
  const [contextConsent, setContextConsent] = useState(false);
  const [contextBusy, setContextBusy] = useState(false);
  const [contextError, setContextError] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  function openQuestion(field: Field, example = "") {
    setQuestionField(field);
    setSuggestion(example);
    setContextValue("");
    setContextConsent(false);
    setContextError(false);
  }
  async function continueQuestion(field: Field, question: string) {
    if (!onFieldAsk || contextBusy || (contextValue && !contextConsent)) return;
    if ((field === "work" || field === "love") && contextValue) {
      setContextBusy(true);
      setContextError(false);
      try {
        const response = await fetch("/api/chemi/profile/question-context", {
          method: "PUT",
          headers: { Authorization: `Bearer ${await getAccessToken()}`, "Content-Type": "application/json" },
          body: JSON.stringify({ topic: field, value: contextValue, consent: true }),
        });
        if (!response.ok) throw Error();
      } catch {
        setContextError(true);
        return;
      } finally {
        setContextBusy(false);
      }
    }
    setQuestionField(null);
    onFieldAsk(topics[field], question, Boolean(contextValue), contextValue ? contextLabels[contextValue][locale] : undefined);
  }
  const [askLeft, setAskLeft] = useState<number | null>(null);
  const name = creatorName(character, locale);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setStatus("loading");
    async function load() {
      if (pending || from) return;
      if (!ready) return;
      if (!authenticated) {
        setStatus("guest");
        return;
      }
      const headers = {
        Authorization: `Bearer ${await getAccessToken()}`,
        "Content-Type": "application/json",
      };
      if (signal.aborted) return;
      let data: Reading;
      if (initial) data = initial;
      else {
        const response = await fetch("/api/chemi/readings", {
          method: "POST",
          headers,
          signal,
          body: JSON.stringify({
            content: "fortune",
            kind: "daily",
            character,
          }),
        });
        const body = await response.json();
        if (signal.aborted) return;
        if (body?.error?.code === "CHEMI_BIRTH_REQUIRED") {
          setStatus("empty");
          return;
        }
        const parsed = response.ok ? parseNewFortune(body) : null;
        if (!parsed) throw Error();
        data = parsed;
      }
      setReading(data);
      setPoints(data.reward?.points ?? 0);
      setStatus("result");
      if (!data.replayed && data.reward && celebratedReading.current !== data.readingId) {
        celebratedReading.current = data.readingId;
        celebrateReward({
          locale,
          points: data.reward.points,
          affinity: { amount: data.reward.exp ?? 0, text: `${name} ${uiText("affinityGain", { exp: data.reward.exp ?? 0 })}` },
          stamps: Number(Boolean(data.reward.stamp)),
        });
      }
      const rewards = await fetch("/api/chemi/rewards/today", {
        headers,
        signal,
      });
      if (rewards.ok) {
        const today = await rewards.json();
        if (signal.aborted) return;
        setPassportPending(Array.isArray(today.pending) && today.pending.includes(character));
        if (today.claimedPoints > 0)
          celebrateReward({ locale, points: today.claimedPoints });
        setPoints(
          today.grants?.find(
            (item: { character: string }) => item.character === character,
          )?.points ??
            data.reward?.points ??
            0,
        );
      }
    }
    void load().catch(() => {
      if (!signal.aborted)
        setStatus((current) => (current === "result" ? current : "error"));
    });
    return () => controller.abort();
  }, [ready, authenticated, user?.id, getAccessToken, from, attempt, locale, initial, character, pending]);

  // 주 버튼 옆 남은 질문 수(시트 04-3 · 10). 질문하기를 열 수 있는 내 결과에서만 읽는다.
  const readingId = reading?.readingId;
  // 대화에서 고른 이야기(분야·행운)가 있으면 결과가 뜬 뒤 그 칸으로 내려간다. 칸은 모두 펼쳐져 있다.
  useEffect(() => {
    if (status !== "result" || !focus) return;
    document.getElementById(`fortune-${focus}`)?.scrollIntoView?.({ block: "center" });
  }, [status, focus]);
  const askable = Boolean(onAsk);
  useEffect(() => {
    if (!askable || !readingId || !authenticated) return;
    const controller = new AbortController();
    void (async () => {
      const response = await fetch(`/api/chemi/ask?r=${encodeURIComponent(readingId)}&c=${character}`, {
        headers: { Authorization: `Bearer ${await getAccessToken()}` },
        signal: controller.signal,
      });
      if (!response.ok) return;
      const { left } = (await response.json()) as { left?: unknown };
      if (!controller.signal.aborted && typeof left === "number") setAskLeft(left);
    })().catch(() => {});
    return () => controller.abort();
  }, [askable, readingId, authenticated, character, getAccessToken]);

  /** 자랑하기 판에서 고른 수단으로 보낸다. 끝난 공유만 보상 확인을 하고, 취소·실패는 성공으로 보이지 않는다. */
  async function share(via: ShareVia) {
    if (!reading || sharing) return;
    setSharing(true);
    try {
      const headers = {
        Authorization: `Bearer ${await getAccessToken()}`,
        "Content-Type": "application/json",
      };
      const response = await fetch("/api/chemi/shares", {
        method: "POST",
        headers,
        body: JSON.stringify({
          readingId: reading.readingId,
          character,
        }),
      });
      if (!response.ok) throw Error();
      const card = (await response.json()) as { url: string; shareId: string };
      const url = new URL(`${card.url}&locale=${locale}`, location.origin).href;
      if (via === "send") await navigator.share({ title: uiText("share"), url });
      else {
        await navigator.clipboard.writeText(url);
        showFanToast({ title: uiText("linkCopied"), tone: "success" });
      }
      setShareOpen(false);
      await completeShare(card.shareId, via, headers, uiText, name);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      showFanToast({ title: uiText("copyFailed"), tone: "error" });
    } finally {
      setSharing(false);
    }
  }
  const back = backHref ?? `/chemi?locale=${locale}`;
  const day = kstDayStart(reading?.kstDate);
  // 오전·오후·밤 한마디는 기기 현지 시각이 그 시간대 시작을 지나면 열린다(CHEMI-DAYPART-1128). 보는 날이 바뀌면 다시 판단한다.
  const openDayparts = useOpenDayparts(reading?.kstDate ?? todayKst());
  const daypartSent = useRef({ readingId: "", seen: new Set<string>() });
  useEffect(() => {
    if (!reading || reading.kstDate !== todayKst()) return;
    const sent = daypartSent.current;
    if (sent.readingId !== reading.readingId) {
      daypartSent.current = { readingId: reading.readingId, seen: new Set() };
      // 같은 날 다시 연 방문: 이 풀이를 이미 받은 뒤의 방문이다. 열려 있던 칸 수와 함께 남긴다.
      if (reading.replayed) sendGa4EventSoon("chemi_daypart_revisit", { opened: DAYPARTS.filter((key) => openDayparts[key]).length });
    }
    for (const key of DAYPARTS)
      if (openDayparts[key] && !daypartSent.current.seen.has(key)) {
        daypartSent.current.seen.add(key);
        sendGa4EventSoon("chemi_daypart_open", { period: key });
      }
  }, [reading, openDayparts]);
  const toolbar = (
    <div className={styles.toolbar}>
      <FanAction
        href={back}
        onClick={exitFortune}
        ariaLabel={uiText("back")}
        leadingIcon={<FanIcon icon={ChevronLeft} />}
        className={styles.round}
      />
      <FanText role="label" className={styles.chip}>
        {name}
      </FanText>
      {status === "result" && (
        <FanText as="time" role="meta">
          {kstDate(day)} ({kstWeekday(locale, day)})
        </FanText>
      )}
    </div>
  );
  if (from) return <ShareLanding locale={locale} from={from} content="fortune" />;
  if (status === "guest")
    return (
      <FanState
        kind="auth"
        title={uiText("signInFortune")}
        actions={<FanAction onClick={login}><ReadingText id="login" /></FanAction>}
      />
    );
  if (status === "loading" || status === "error") {
    return (
      <section data-fortune-result="" className={styles.layout}>
        {toolbar}
        <div className={styles.main}>
          <header className={styles.head}>
            <FanSkeleton width="30%" />
            <FanSkeleton width="65%" />
            {status === "loading" ? (
              <>
                <FanSkeletonStatus locale={locale} />
                <FanSkeleton shape="block" className={styles.hero} />
              </>
            ) : (
              <FanState
                bodyTitle
                className={styles.failedHero}
                inline
                kind="error"
                title={uiText("resultFailure")}
                actions={
                  <FanAction size="sm" onClick={() => retry((n) => n + 1)}>
                    <ReadingText id="retry" />
                  </FanAction>
                }
              />
            )}
          </header>
          <div className={styles.panel} aria-hidden="true">
            <FanSkeleton width="30%" />
            <FanSkeletonRows rows={4} />
          </div>
        </div>
        <div className={styles.errorCta} aria-hidden="true">
          <FanSkeleton shape="block" />
        </div>
      </section>
    );
  }
  if (reading?.result.locked && reading.result.chart)
    return <article className={styles.layout} data-fortune-result="">{toolbar}<div className={styles.main}><FortuneManse locale={locale} result={reading.result} name={name} character={character} /></div></article>;
  if (status === "empty" || !reading || reading.result.locked)
    return (
      <FanState
        kind="empty"
        title={uiText("noResult")}
        action={{ href: back, label: uiText("backPlay") }}
      />
    );
  const { result } = reading;
  const korean = locale === "ko";
  const english = locale === "en";
  const terms = korean || english ? null : sajuTerms(locale);
  const grade = korean ? result.grade.name : uiText(gradeKey(result.score));
  // 한 줄 제목: 말투로 다시 쓴 제목 → 오늘 일진 한 줄(04-3 · 01) → 등급 이름.
  const headline =
    (korean ? reading.styled?.headline || dayHeadline(result.evidence.tenGod, result.grade.name)
      : english ? englishHeadline(result.score, result.evidence.tenGod) : grade) || grade;
  const fields = [
    [korean ? "일·학업" : uiText("work"), "work", result.fields.work],
    [uiText("money"), "money", result.fields.money],
    [uiText("love"), "love", result.fields.love],
    [korean ? "건강·쉼" : uiText("health"), "rest", result.fields.rest],
    [uiText("people"), "people", result.fields.people],
  ] as const;
  const premium = Boolean(onAsk && onFieldAsk);
  const askField = (label: string) => uiText("askAboutField", { field: label });
  const examplesFor = (field: Field) => korean
    ? premiumExamplesKo[field]
    : askExamples(topics[field], character, locale).slice(0, 3);
  const highest = fields.reduce((a, b) => (b[2] > a[2] ? b : a))[1];
  const lowest = fields.reduce((a, b) => (b[2] < a[2] ? b : a))[1];
  const best = Math.max(...Object.values(result.periods));
  const bar = (label: string, value: number, key?: string) => (
    <div className={styles.barRow} key={key ?? label}>
      <FanText role="meta">{label}</FanText>
      <FanNumber locale={locale} value={value} />
      <FanValueBar label={label} value={value} highlighted={value === best} />
    </div>
  );
  const stage = (korean ? stageNotes : englishStages)[result.evidence.stage];
  const spirit = (korean ? spiritNotes : englishSpirits)[result.evidence.spirit];
  const useful = elements[koManse.elementCodes.indexOf(result.evidence.useful)];
  const todayGod = tenGods.find((god) => god === result.evidence.tenGod);
  const localizedBasis = terms ? [
    { term: uiText("today"), value: localizedDayPillar(locale, result.evidence.dayPillar), plain: "" },
    { term: uiText("tenGodTitle"), value: todayGod ? terms.god(todayGod) : "", plain: "" },
    { term: uiText("elements"), value: useful ? terms.element(useful) : "", plain: "" },
    { term: uiText("yearFlow"), value: localizedDayPillar(locale, result.evidence.yearPillar), plain: "" },
  ].filter((row) => row.value) : [];
  const sayLine = !korean ? (english ? englishFortuneVoice[character] : uiText(flowKey(result.score))) :
    reading.styled?.share?.line ??
    // 행운색·시간은 아래 '오늘의 행운'이 보여 주므로, 한마디는 등급에 맞춘 최애의 말(talk 1)로 한다(A9).
    fortuneTalkLine(character, 1, {
      score: result.score,
      grade: result.grade.name,
      work: result.fields.work,
      money: result.fields.money,
      people: result.fields.people,
      luckyHour: null,
      color: result.luck.color,
    });
  // 오늘 날짜의 결과에만 그날의 카드(기념 카드·응원 부적)와 내일·이번 주 줄을 건다.
  const isToday = reading.kstDate === todayKst();
  const cardKind = isToday ? dayCardKind(result.score) : null;
  const deepTarget = { character, locale, readingId: reading.readingId };
  const actions = <ResultActions locale={locale} sharing={sharing} onShare={() => setShareOpen(true)} />;
  const merged = headline === grade;
  // 쉬어 가는 날(50~59)은 숫자보다 등급 이름을 먼저 보인다(04-3 · 12). 자랑하기 카드에도 숫자를 넣지 않는다.
  const rest = result.score < 60;
  // 보상 줄(04-3 · 02)은 오늘 결과에서만. 받은 것 → 이미 받은 최애 → 패스포트가 없어 보류된 3P 순서로 한 줄.
  const received = Boolean(reading.replayed) && points > 0;
  const rewardParts = [
    points > 0 && !received && <EarnBadge key="points" locale={locale} points={points} variant="inline" />,
    reading.reward?.stamp && <FanText key="stamp" role="meta"><ReadingText id="stamp" /></FanText>,
    Boolean(reading.reward?.exp) && (
      <AffinityBadge key="exp" amount={reading.reward?.exp ?? 0} label={uiText("affinityGain", { exp: reading.reward?.exp ?? 0 })} />
    ),
    points > 0 && !received && <FanText key="share" role="meta">{uiText("shareOf", { name })}</FanText>,
    received && <FanText key="received" role="meta">{uiText("receivedToday", { name })}</FanText>,
  ].filter(Boolean);
  const rewardRow = !isToday ? null : passportPending && points <= 0 ? (
    <FanAction variant="text" className={styles.passportRow} href={`/c/${character}?locale=${locale}`} trailingIcon={<FanIcon icon={ChevronRight} size={16} />}>
      <span className={styles.rewardRow}>
        <FanText role="label" className={styles.go}>
          <MileageText template={uiText("passportReward")} locale={locale} amounts={{ points: { value: CHEMI_PASSPORT_DAILY_POINTS, kind: "earn" } }} />
        </FanText>
        {Boolean(reading.reward?.exp) && (
          <AffinityBadge amount={reading.reward?.exp ?? 0} label={uiText("affinityGain", { exp: reading.reward?.exp ?? 0 })} />
        )}
      </span>
    </FanAction>
  ) : rewardParts.length > 0 ? (
    <div className={styles.rewardRow}>{rewardParts}</div>
  ) : null;
  const primaryAction = (
    <FanAction
      variant="primary"
      fullWidth
      {...(onAsk ? { onClick: onAsk } : { href: `/chemi?locale=${locale}` })}
    >
      <ReadingText id={onAsk ? "askFromResult" : "otherFortunes"} />
      {onAsk && askLeft !== null ? <FanText role="meta" className={styles.askCount}>{uiText("askCount", { count: askLeft })}</FanText> : null}
    </FanAction>
  );

  const say = (key: string, values?: Record<string, string | number>) => uiText(key as Parameters<typeof uiText>[0], values);
  return (
    <article data-fortune-result="" className={styles.layout}>
      {toolbar}
      <div className={styles.main}>
        <div className={styles.topMain}>
        {result.chart && (
          <FanAvatarRail
            locale={locale}
            label={uiText("favorite")}
            current={character}
            items={fortuneCharacters.filter(({ id }) => id !== "dosa").map(({ id }) => ({
              key: id,
              name: creatorName(id, locale),
              image: { src: `/chemi/fortune/avatar-${id}-v1.jpg` },
              href: `/chemi/fortune?locale=${locale}&c=${id}`,
              // 같은 경로로 가는 링크는 흐름이 주소를 다시 읽지 않아 화면이 남는다. 흐름이 직접 바꾸고, 새 탭으로 여는 누름은 브라우저에 맡긴다.
              onSelect: onCharacter && ((event: MouseEvent) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                onCharacter(id);
              }),
            }))}
          />
        )}
        <FortuneManse key={reading.readingId} locale={locale} result={result} name={name} character={character} />
        <header className={styles.head}>
          <FanText as="p" role="meta">
            {uiText("todayBy", { pillar: localizedDayPillar(locale, result.evidence.dayPillar), name })}
          </FanText>
          {/* 점수·등급 다음 줄에 오늘을 한 줄로 말하는 제목(04-3 · 01). 제목이 등급 이름뿐이면 점수 옆에 둔다. */}
          {merged ? (
            <div className={styles.headScore}>
              {!rest && <FanNumber size="xl" locale={locale} value={result.score} />}
              <FanHeading as={result.chart ? "h2" : "h1"}>{headline}</FanHeading>
            </div>
          ) : rest ? (
            <>
              {/* 쉬어 가는 날은 숫자 대신 등급 이름이 시선 중심이다(04-3 · 12). */}
              <FanHeading as={result.chart ? "h2" : "h1"}>{grade}</FanHeading>
              <FanText as="p" role="item" className={styles.grade}>{headline}</FanText>
            </>
          ) : (
            <>
              <div className={styles.headScore}>
                {!rest && <FanNumber size="xl" locale={locale} value={result.score} />}
                <FanText as="p" role="item" className={styles.grade}>{grade}</FanText>
              </div>
              <FanHeading as={result.chart ? "h2" : "h1"}>{headline}</FanHeading>
            </>
          )}
          <FortuneHero character={character} />
          {(cardKind || rewardRow) && <section className={`${styles.panel} ${styles.scorePanel}`}>
            {rewardRow}
            {cardKind && (
              <FanAction
                variant="text"
                className={deep.cardLink}
                href={deepHref("card", deepTarget)}
                trailingIcon={<FanIcon icon={ChevronRight} size={16} />}
              >
                <ReadingText id={cardKind} />
              </FanAction>
            )}
          </section>}
        </header>
        </div>
        <section className={`${styles.section} ${styles.fieldsSec}`}>
          <FanHeading><ReadingText id="areas" /></FanHeading>
          <ul className={styles.fields}>
            {fields.map(([label, key, value]) => {
              const rank = key === highest ? "highest" : key === lowest ? "lowest" : null;
              const basis = korean
                ? fortuneFieldDetail(key, value, { ...result.evidence, voice: character }, rank, false).basis
                : localizedFieldBasis(locale, key, result.evidence);
              return (
                <li data-row="" id={`fortune-${key}`} key={key}>
                  <div className={styles.fieldRow}>
                    <FanText role="label">{label}</FanText>
                    <FanNumber locale={locale} value={value} />
                    <FanValueBar value={value} highlighted={key === highest} />
                  </div>
                  <div className={styles.fieldMore}>
                    <FanText as="p" role="body">{localizedFieldNote(key, value, say)}</FanText>
                    {basis && <details>
                      <summary><ReadingText id="fieldBasis" /><FanIcon icon={ChevronDown} size={16} /></summary>
                      <FanText as="p" role="meta">{basis}</FanText>
                    </details>}
                    {premium && <FanAction variant="text" size="sm" onClick={() => openQuestion(key)}>{askField(label)}</FanAction>}
                  </div>
                </li>
              );
            })}
          </ul>
          {premium && (
            <section className={`${styles.section} ${styles.nextAskSec}`}>
              <FanHeading>{korean ? "이어서 물어볼 질문" : uiText("askExamples")}</FanHeading>
              {examplesFor("love").map((example) => (
                <FanAction key={example} variant="text" className={styles.nextAsk} leadingIcon={<FanIcon icon={LockKeyhole} />} onClick={() => openQuestion("love", example)}>
                  {example}
                </FanAction>
              ))}
            </section>
          )}
        </section>
        {premium && questionField && <FanSheet
          open
          onOpenChange={(open) => { if (!open && !contextBusy) setQuestionField(null); }}
          title={askField(fields.find(([, key]) => key === questionField)?.[0] ?? "")}
          closeLabel={uiText("close")}
        >
          <FanText as="p" role="meta">
            {[questionContextCopy[locale].cost, askLeft !== null && questionContextCopy[locale].remaining.replace("{count}", new Intl.NumberFormat(locale).format(askLeft))].filter(Boolean).join(" · ")}
          </FanText>
          {(questionField === "work" || questionField === "love") && <fieldset disabled={contextBusy} className={styles.contextFields}>
            <legend><FanText role="label">{questionContextCopy[locale][questionField]}</FanText></legend>
            <div className={styles.contextChips}>
              {questionContext[questionField].map((value) => (
                <FanAction key={value} variant="neutral" size="sm" aria-pressed={contextValue === value} onClick={() => { setContextValue(value); setContextConsent(false); }}>
                  {contextLabels[value][locale]}
                </FanAction>
              ))}
              <FanAction variant="neutral" size="sm" aria-pressed={!contextValue} onClick={() => { setContextValue(""); setContextConsent(false); }}>
                {questionContextCopy[locale].skip}
              </FanAction>
            </div>
            {contextValue && <CheckLabel checked={contextConsent} onChange={setContextConsent}>
              {questionContextCopy[locale].consent}
            </CheckLabel>}
          </fieldset>}
          {contextError && <div role="alert" className={styles.saveError}><FanIcon icon={CircleAlert} size={16} /><FanText as="p" role="meta">{uiText("saveFailed")}</FanText></div>}
          <div className={styles.section}>
            {(suggestion ? [suggestion] : examplesFor(questionField)).map((example) => (
              <FanAction key={example} variant="text" className={styles.nextAsk} disabled={contextBusy || Boolean(contextValue && !contextConsent)} onClick={() => void continueQuestion(questionField, example)}>{example}</FanAction>
            ))}
            <FanAction disabled={contextBusy || Boolean(contextValue && !contextConsent)} onClick={() => void continueQuestion(questionField, "")}>{uiText("askTopicFree")}</FanAction>
          </div>
        </FanSheet>}
        <div className={styles.restCol}>
        <section id="fortune-flow" className={`${styles.section} ${styles.flowSec}`}>
          <FanHeading><ReadingText id="todayFlow" /></FanHeading>
          <FanText as="p" role="body">{korean ? fortuneFlow(result.grade.name, { ...result.evidence, voice: character }) : english ? englishFortuneFlow(uiText(flowKey(result.score)), result.evidence) : uiText(flowKey(result.score))}</FanText>
        </section>
        <section id="fortune-times" className={`${styles.section} ${styles.timesSec}`}>
          <FanHeading><ReadingText id="timeWindow" /></FanHeading>
          <div className={styles.times}>
            {(
              [
                [uiText("morning"), "morning"],
                [uiText("afternoon"), "afternoon"],
                [uiText("night"), "night"],
              ] as const
            ).map(([label, key]) => (
              <div key={key}>
                {bar(label, result.periods[key])}
                <FanText as="p" role="meta">
                  {uiText("periodAt", {
                    hours: korean ? periodHours[key] : ({ morning: "05:00–11:00", afternoon: "11:00–17:00", night: "17:00–23:00" })[key],
                    line: korean ? periodLine(key, band(result.periods[key]), character) : uiText(periodKey(key, result.periods[key])),
                  })}
                </FanText>
                <DaypartNote
                  period={key}
                  open={openDayparts[key]}
                  text={korean ? daypartLine(key, result.periods[key], character) : uiText(daypartKey(key, result.periods[key]))}
                />
              </div>
            ))}
          </div>
        </section>
        {(stage || spirit) && (
          <section className={`${styles.section} ${styles.starsSec}`}>
            <FanHeading><ReadingText id="cycle" /></FanHeading>
            <dl className={styles.stars}>
              {stage && (
                <div>
                  <FanText as="dt" role="meta">
                    <ReadingText id="lifeStage" />
                  </FanText>
                  <dd>
                    <FanText as="strong" role="item">
                      {terms?.stage(result.evidence.stage) ?? stage[0]}
                    </FanText>
                    {!terms && <FanText as="p" role="meta">
                      {korean ? stageLine(result.evidence.stage, character) : stage[1]}
                    </FanText>}
                  </dd>
                </div>
              )}
              {spirit && (
                <div>
                  <FanText as="dt" role="meta">
                    <ReadingText id="spirits" />
                  </FanText>
                  <dd>
                    <FanText as="strong" role="item">
                      {terms?.spirit(result.evidence.spirit) ?? spirit[0]}
                    </FanText>
                    {!terms && <FanText as="p" role="meta">
                      {korean ? spiritLine(result.evidence.spirit, character) : spirit[1]}
                    </FanText>}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}
        <section id="fortune-luck" className={`${styles.section} ${styles.luckSec}`}>
          <FanHeading><ReadingText id="luck" /></FanHeading>
          <dl className={styles.facts}>
            {Object.entries({
              [uiText("tableColor")]: luckValue(result.luck.color, locale),
              [uiText("tableNumber")]: result.luck.number,
              [uiText("tableDirection")]: luckValue(result.luck.direction, locale),
              [uiText("tableItem")]: luckValue(result.luck.item, locale),
              [uiText("tableLuckyhour")]:
                result.luck.luckyHour &&
                uiText("hourRange", { start: result.luck.luckyHour.start, end: result.luck.luckyHour.end }),
              [uiText("tableResthour")]:
                result.luck.restHour &&
                uiText("hourRange", { start: result.luck.restHour.start, end: result.luck.restHour.end }),
            }).map(
              ([label, value]) =>
                value != null && (
                  <div key={label}>
                    <dt>{label}</dt>
                    <FanText as="dd" role="label">
                      {value}
                    </FanText>
                  </div>
                ),
            )}
          </dl>
        </section>
        </div>
        <section className={`${styles.panel} ${styles.whyPanel}`}>
          <FanDisclosure label={uiText("whyScore")}>
            <ReadingBasisRows rows={korean ? fortuneBasis(result.evidence).filter((row) => row.term !== "12운성") /* 12운성은 위 '오늘 내 기운'이 이미 보여 준다(A9). */ : english ? englishFortuneBasis(result.evidence) : localizedBasis} />
          </FanDisclosure>
        </section>
        <div className={styles.mobileActions}>{actions}</div>
      </div>
      <aside className={styles.side}>
        <section className={styles.reaction}>
          <FanText as="strong" role="item" className={styles.said}>
            {uiText("theirWords", { name })}
          </FanText>
          <FanText as="p" role="body">
            {sayLine}
          </FanText>
          {!mobileAction && <div className={styles.cta}>{primaryAction}</div>}
          <div className={styles.desktopOnly}>{actions}</div>
        </section>
        {paidPreview && <DatePurchase key={character} character={character} locale={locale} />}
        {isToday && (
          <nav className={styles.nextList} aria-label={uiText("more")}>
            {(["tomorrow", "week"] as const).map((view) => (
              <FanAction variant="text" key={view} className={styles.nextItem} href={deepHref(view, deepTarget)}>
                <span className={styles.nextRow}>
                  <FanText role="item">
                    <ReadingText id={view === "tomorrow" ? "deepTomorrow" : "deepWeek"} />
                  </FanText>
                  <FanIcon icon={ChevronRight} />
                </span>
              </FanAction>
            ))}
          </nav>
        )}
        <footer className={styles.legal}>
          <FanText as="p" role="meta">
            <ReadingText id="fun" />
          </FanText>
          {reading.styled && (
            <FanText as="p" role="meta">
              <ReadingText id="ai" />
            </FanText>
          )}
        </footer>
      </aside>
      {mobileAction && <div className={styles.mobileCta}>{primaryAction}</div>}
      {/* 다른 최애는 위 최애 줄로 고른다(K-32a162). 아래에는 다른 콘텐츠만. */}
      <ResultLoop locale={locale} content="fortune" character={character} creators={!result.chart} />
      <ShareSheet open={shareOpen} onOpenChange={setShareOpen} sharing={sharing} onShare={(via) => void share(via)}>
        <div className={styles.shareCard}>
          <img src={`/chemi/fortune/avatar-${character}-v1.jpg`} alt="" />
          <span>
            <span className={styles.headScore}>
              {!rest && <FanNumber locale={locale} value={result.score} />}
              <FanText role="item">{grade}</FanText>
            </span>
            <FanText role="body">{sayLine}</FanText>
            <FanText role="meta">{name}</FanText>
          </span>
        </div>
        <SaveResultImage
          title={rest ? grade : `${result.score} · ${grade}`}
          detail={sayLine}
          art={`/chemi/fortune/avatar-${character}-v1.jpg`}
        />
      </ShareSheet>
    </article>
  );
}
