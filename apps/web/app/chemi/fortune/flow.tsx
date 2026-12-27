"use client";

import { landscapeSrcSet } from "@/features/chemi/ui/scene-art";
import { SceneSound } from "@/features/chemi/ui/scene-sound";
import { SceneVideo } from "@/features/chemi/ui/scene-video";
import { useReadingCopy, ReadingText, ReadingTitle } from "@/features/chemi/i18n/reading-ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { FanState } from "@/components/fan-ui/fan-state";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { FanText } from "@/components/fan-ui/fan-text";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import {
  parseFortuneStep,
  reachableFortuneStep,
  type FortuneStep,
} from "@/features/chemi/domain/step";
import type { AppLocale } from "@/i18n/locales";
import { BirthSheet, type BirthInput } from "./birth-sheet";
import {
  fortuneCalcLine,
  fortuneCharacters,
  fortuneEnterLine,
  type FortuneCharacterId,
} from "./lines";
import {
  ChemiRequestError,
  isAuthFailure,
  loadParticipation,
  parseTodayFortune,
  requestFortune,
  saveBirth,
  type FortuneReading,
  type Participation,
} from "./reading";
import { gradeKey } from "./deep/copy";
import type { AskTopic } from "@/features/chemi/ask/lines";
import { AskScene } from "@/features/chemi/ask/ask-scene";
import { exitFortune } from "./exit";
import { askGo, useAskLocation } from "@/features/chemi/ask/location";
import { FortuneResult } from "./result";
import { Under14 } from "./under-14";
import styles from "./scene.module.css";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { useChemiNickname } from "@/features/chemi/use-chemi-nickname";

const art = "/chemi/fortune";
/**
 * 입장 화면의 사진 → 캐릭터 변신 영상 판(`<최애>-photo-to-character-<판>`, 휴대폰 첫 입장에 한 번). 끝 프레임이 지금 입장 그림과 같은 것만 넣는다.
 * 영상은 세로 원화와 같은 2:3 이라 정지 그림과 같은 자리에 겹친다. 도사는 사진이 없어 비운다.
 */
const photoToCharacter: Partial<Record<FortuneCharacterId, string>> = { changha: "v1", elina: "v2", yuna: "v2" };

type Phase = "idle" | "calc" | "error";
/** 오류 안내를 가른다: 로그인 만료, 서비스 거절, 연결 끊김. */
type Failure = "auth" | "service" | "network";
const failureTitle = {
  auth: "expired",
  service: "fortuneFailure",
  network: "offline",
} as const;
type Sheet = null | "login" | "birth";

function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const character = fortuneCharacters.find((c) => c.id === params.get("c"));
  return {
    step: parseFortuneStep(params.get("step")),
    character: character?.id ?? "changha",
    readingId: params.get("r"),
  };
}

function writeUrl(patch: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(patch))
    value === null ? params.delete(key) : params.set(key, value);
  const url = `${window.location.pathname}?${params}`;
  window.history.replaceState(window.history.state, "", url);
}



function voicedReading(reading: FortuneReading, character: FortuneCharacterId): FortuneReading {
  if (reading.result.locked) return reading;
  const evidence = { ...reading.result.evidence, voice: character };
  return { ...reading, result: { ...reading.result, evidence } };
}

export function FortuneFlow({
  locale,
  initialCharacter,
  restoring: restoringFromUrl = false,
  askEnabled = false,
  paidPreview = false,
}: {
  locale: AppLocale;
  initialCharacter?: string;
  /** DEV 시험 모드에서만 결과의 날짜 지정(포인트)을 보인다. */
  askEnabled?: boolean;
  paidPreview?: boolean;
  /** 주소에 단계와 결과가 있어 저장된 결과를 불러오는 중이면 입장 화면 대신 불러오는 모양을 그린다. */
  restoring?: boolean;
}) {
  const text = useReadingCopy();
  const ask = useAskLocation();
  const { ready, authenticated, getAccessToken, login } = useByUsAuth();
  const nickname = useChemiNickname();
  // 대화 줄은 한국어 표라 별명도 한국어 화면에서만 부른다(다른 언어는 공통 글자).
  const koNickname = locale === "ko" ? nickname : null;
  const [step, setStep] = useState<FortuneStep>("enter");
  /** 변신 영상이 끝났거나 건너뛰어 대사 카드를 보여도 되는 영상 주소. */
  const [introDone, setIntroDone] = useState<string | null>(null);
  const [questionSeed, setQuestionSeed] = useState<{ text: string; contextTopic?: AskTopic; contextLabel?: string }>({ text: "" });
  const [character, setCharacter] = useState<FortuneCharacterId>(() => fortuneCharacters.find(({ id }) => id === initialCharacter)?.id ?? "changha");
  const [reading, setReading] = useState<FortuneReading>();
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState<Failure>("network");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [needBirth, setNeedBirth] = useState(false);
  const [birthBusy, setBirthBusy] = useState(false);
  const [birthError, setBirthError] = useState<string | null>(null);
  const [under14, setUnder14] = useState(false);
  const [restoring, setRestoring] = useState(restoringFromUrl);
  const [participation, setParticipation] = useState<Participation>(null);
  const abort = useRef<AbortController | null>(null);
  /** 화면에 있는 `reading`을 받은 최애. 주소의 최애와 다르면 그 결과는 이 주소의 것이 아니다. */
  const readingOf = useRef<FortuneCharacterId | null>(null);
  // 결과 화면은 받은 풀이가 바뀔 때만 다시 그리므로 같은 객체를 넘긴다.
  const voiced = useMemo(() => reading && voicedReading(reading, character), [reading, character]);

  const name = creatorName(character, locale);

  /** 주소의 결과 번호로 저장된 결과를 불러온다. 결과가 없으면 입장으로 돌린다. */
  const restore = useCallback(
    async (readingId: string, id: FortuneCharacterId, target: FortuneStep) => {
      if (!ready) return;
      if (!authenticated) {
        writeUrl({ step: null, r: null });
        setRestoring(false);
        return;
      }
      // 계산 요청과 같은 자리에 둔다 — 뒤로·앞으로로 떠나면 onPop 이 끊어서 늦은 답이 화면을 끌고 가지 못한다.
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      try {
        const response = await fetch(
          `/api/chemi/readings/${encodeURIComponent(readingId)}?c=${id}`,
          { headers: { Authorization: `Bearer ${await getAccessToken()}` }, signal: controller.signal },
        );
        const data = parseTodayFortune(await response.json().catch(() => null));
        if (abort.current !== controller) return;
        if (!response.ok || !data) throw Error();
        readingOf.current = id;
        setReading({ ...data, readingId, replayed: true });
        if (target !== "result") {
          const url = new URL(window.location.href);
          url.searchParams.set("step", "result");
          history.replaceState(history.state, "", url);
        }
        setStep("result");
      } catch {
        // 떠났거나 새 요청이 이어받았으면 이 요청의 실패는 화면에 반영하지 않는다.
        if (abort.current !== controller) return;
        writeUrl({ step: null, r: null });
        setStep("enter");
        showFanToast({ title: text("fortuneMissing") });
      } finally {
        if (abort.current === controller) setRestoring(false);
      }
    },
    [ready, authenticated, getAccessToken, text],
  );

  // 첫 진입: 주소의 단계·최애를 읽는다. 결과가 없으면 입장으로 돌린다.
  useEffect(() => {
    const url = readUrl();
    setCharacter(url.character);
    if (url.step !== "enter") {
      if (!url.readingId) {
        writeUrl({ step: null, r: null });
        setRestoring(false);
        return;
      }
      void restore(url.readingId, url.character, url.step);
    }
    const controller = new AbortController();
    void loadParticipation(controller.signal)
      .then(setParticipation)
      .catch(() => {});
    return () => controller.abort();
    // 한 번만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, authenticated]);

  useEffect(() => () => abort.current?.abort(), []);

  const run = useCallback(
    async (id: FortuneCharacterId) => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 15000);
      setPhase("calc");
      const started = Date.now();
      try {
        const data = await requestFortune(
          await getAccessToken(),
          id,
          controller.signal,
        );
        const wait = Math.max(0, 1200 - (Date.now() - started));
        await new Promise((resolve) => setTimeout(resolve, wait));
        if (abort.current !== controller) return;
        if (controller.signal.aborted) throw Error();
        readingOf.current = id;
        setReading(data);
        setPhase("idle");
        setNeedBirth(false);
        writeUrl({ step: "result", r: data.readingId });
        setStep("result");
      } catch (error) {
        // 다른 단계로 떠났거나 새 요청이 이어받은 요청의 끝은 화면에 반영하지 않는다.
        if (abort.current !== controller) return;
        if (error instanceof ChemiRequestError && error.code === "CHEMI_BIRTH_REQUIRED") {
          writeUrl({ step: null });
          setStep("enter");
          setPhase("idle");
          setNeedBirth(true);
          setSheet("birth");
          return;
        }
        setFailure(
          timedOut || !(error instanceof ChemiRequestError)
            ? "network"
            : isAuthFailure(error)
              ? "auth"
              : "service",
        );
        setPhase("error");
      } finally {
        clearTimeout(timer);
      }
    },
    [getAccessToken],
  );

  // 브라우저 뒤로·앞으로 이동. 계산 중이던 기록으로 앞으로 오면 같은 요청을 다시 이어 간다.
  useEffect(() => {
    function onPop() {
      if (window.location.pathname !== "/chemi/fortune") return;
      // 계산 중에 떠나면 요청을 끊어, 늦게 온 응답이 화면을 끌고 가지 못하게 한다.
      abort.current?.abort();
      abort.current = null;
      setRestoring(false);
      const url = readUrl();
      setCharacter(url.character);
      setPhase("idle");
      // 이전 최애의 결과가 남아 있어도 주소의 최애 결과가 아니면 없는 것으로 본다.
      const shown = reading && readingOf.current === url.character ? reading : undefined;
      if (url.step === "calc" && !shown) {
        if (!authenticated) {
          writeUrl({ step: null });
          setStep("enter");
          return;
        }
        setStep("calc");
        void run(url.character);
        return;
      }
      // 다른 최애로 바꾼 뒤 그 최애의 결과를 받았으면 보던 결과는 화면에 없다. 주소의 결과 번호로 다시 불러온다.
      if (url.step !== "enter" && !shown && url.readingId && authenticated) {
        setRestoring(true);
        void restore(url.readingId, url.character, url.step);
        return;
      }
      const next = url.step !== "enter" && shown ? "result" : reachableFortuneStep(url.step, false);
      // 주소가 가리키는 단계와 보이는 단계가 다르면 주소를 보이는 단계에 맞춘다.
      if (next !== url.step)
        writeUrl({ step: next === "enter" ? null : next, r: shown?.readingId ?? null });
      setStep(next);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [reading, authenticated, run, restore]);

  function start() {
    if (!authenticated) return setSheet("login");
    writeUrl({ step: "calc", c: character });
    setStep("calc");
    void run(character);
  }

  async function saveBirthAndGo(birth: BirthInput) {
    setBirthBusy(true);
    setBirthError(null);
    try {
      await saveBirth(await getAccessToken(), birth);
      setSheet(null);
      writeUrl({ step: "calc", c: character });
      setStep("calc");
      void run(character);
    } catch (error) {
      if (error instanceof ChemiRequestError && error.code === "CHEMI_UNDER_14") {
        setSheet(null);
        setUnder14(true);
      } else {
        setBirthError(text("saveFailed"));
      }
    } finally {
      setBirthBusy(false);
    }
  }

  function choose(id: FortuneCharacterId) {
    setCharacter(id);
    writeUrl({ c: id });
  }

  /**
   * 결과 위 최애 줄: 다른 최애의 입장 화면으로 바꾼다. 새 문서로 연 것과 같은 화면이며, 뒤로 가기는 보던 결과로 돌아간다.
   * 보던 풀이는 남겨 둔다 — `readingOf`가 그 최애를 기억해 뒤로 왔을 때만 다시 보인다.
   */
  function switchFromResult(id: FortuneCharacterId) {
    if (id === character) return;
    abort.current?.abort();
    abort.current = null;
    const params = new URLSearchParams(window.location.search);
    params.delete("step");
    params.delete("r");
    params.set("c", id);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setCharacter(id);
    setPhase("idle");
    setNeedBirth(false);
    setStep("enter");
    window.scrollTo(0, 0);
  }

  if (under14) return <Under14 locale={locale} />;

  if (restoring)
    return <FortuneResult pending locale={locale} character={character} backHref={`/chemi?locale=${locale}`} />;

  if (step === "result" && reading && askEnabled && ask)
    return (
      <AskScene
        locale={locale}
        content="fortune"
        character={character}
        readingId={reading.readingId}
        at={ask}
        useQuestionContext={questionSeed.contextTopic}
        questionContextLabel={questionSeed.contextLabel}
        initialQuestion={ask.step === "write" ? questionSeed.text : undefined}
        result={reading.result.locked ? undefined : text("scoreGrade", { score: reading.result.score, grade: locale === "ko" ? reading.result.grade.name : text(gradeKey(reading.result.score)) })}
      />
    );
  if (step === "result" && reading)
    return (
      <FortuneResult
        locale={locale}
        initial={voiced}
        character={character}
        backHref={`/chemi?locale=${locale}`}
        onAsk={askEnabled ? () => askGo({ step: "result" }) : undefined}
        onFieldAsk={askEnabled ? (topic, question, useContext, contextLabel) => {
          setQuestionSeed({ text: question, contextTopic: useContext ? topic : undefined, contextLabel });
          askGo({ step: "write", topic });
        } : undefined}
        onCharacter={switchFromResult}
        paidPreview={paidPreview}
      />
    );

  const entering = step === "enter" && !needBirth;
  // 영상 앞 2초는 실제 사진이라 '구름에 올라왔다' 대사가 먼저 뜨면 어긋난다. 영상이 끝나거나 건너뛰기 전까지 대사 카드를 자리만 둔 채 숨긴다.
  const introSrc = step === "enter" && photoToCharacter[character]
    ? `/public-assets/cms-assets/chemi/video/${character}-photo-to-character-${photoToCharacter[character]}`
    : undefined;
  const holdIntro = introSrc !== undefined && introDone !== introSrc;
  const settleIntro = () => setIntroDone(introSrc ?? null);
  const line = step === "calc" ? fortuneCalcLine(character)
    : needBirth ? fortuneEnterLine(character, koNickname, "birth")
    : koNickname ? fortuneEnterLine(character, koNickname)
    : text(`fortuneEnter_${character}`);
  const wideArt = character === "changha" ? `${art}/fortune-changha-gat-v3.webp` : `${art}/fortune-${character}-wide-v2.webp`;
  const mobileArt = character === "changha" ? `${art}/fortune-changha-gat-v3.webp` : `${art}/fortune-${character}-v2.webp`;
  return (
    <div className={styles.page} data-fortune-flow={step}>
      <div className={styles.chips}>
        <FanAction
          variant="neutral"
          href={`/chemi?locale=${locale}`}
          ariaLabel={entering ? text("chemiExit") : text("back")}
          leadingIcon={<FanIcon icon={ChevronLeft} />}
          className={styles.round}
          onClick={exitFortune}
        />
        <SceneSound content="fortune" locale={locale} reveal={false} />
        {step === "enter" ? (
          <>
            <div className={styles.pick} role="group" aria-label={text("favorite")}>
              {fortuneCharacters.filter(({ id }) => id !== "dosa").map((c) => (
                <FanAction
                  key={c.id}
                  variant="text"
                  className={styles.pickItem}
                  aria-pressed={c.id === character}
                  onClick={() => choose(c.id)}
                >
                  <img src={`${art}/avatar-${c.id}-v1.jpg`} alt="" />
                  <FanText role={c.id === character ? "label" : "meta"}>
                    {creatorName(c.id, locale)}
                  </FanText>
                </FanAction>
              ))}
            </div>
          </>
        ) : (
          <>
            <FanText role="label" className={styles.nameChip}>
              {name}
            </FanText>
          </>
        )}
      </div>
      <div className={styles.stage} data-failed={phase === "error" || undefined}>
        {/* 불러오기 실패에서는 인물 그림 없이 상태와 다시 시도만 보인다. */}
        {phase !== "error" && <div className={styles.art}>
          <picture>
            <source media="(min-width: 48rem)" srcSet={landscapeSrcSet(wideArt)} />
            <img src={mobileArt} alt={text("cloudArt", { name })} />
          </picture>
          {introSrc && (
            <SceneVideo src={introSrc!} once mobileOnly objectPosition="center 25%" onSettle={settleIntro} />
          )}
        </div>}
        {phase === "error" ? (
          <FanState
            inline
            kind={failure === "auth" ? "auth" : "error"}
            title={text(failureTitle[failure])}
            actions={
              failure === "auth" ? (
                <FanAction size="sm" onClick={login}>
                  <ReadingText id="login" />
                </FanAction>
              ) : (
                <FanAction size="sm" onClick={() => void run(character)}>
                  <ReadingText id="retry" />
                </FanAction>
              )
            }
          />
        ) : (
          <div className={styles.controls} data-intro-hold={holdIntro || undefined}>
            {entering && (
              <div className={styles.title}>
                <FanHeading as="h1"><ReadingTitle id="fortune" /></FanHeading>
                {participation && (
                  <FanText role="meta">{text(`${participation.period}Views`, { count: participation.count.toLocaleString(locale) })}</FanText>
                )}
              </div>
            )}
            {/* 기다리는 화면의 실측 참여자 수 한 줄. 최애의 말이 아니라 화면 글이다(K-9ca308, K-7ddb53). */}
            {step === "calc" && participation && (
              <FanText role="meta">{text(`${participation.period}Views`, { count: participation.count.toLocaleString(locale) })}</FanText>
            )}
            <section className={styles.dialog} aria-live="polite">
              <p className={styles.who}>
                <FanText as="strong" role="item">
                  {name}
                </FanText>
              </p>
              <FanText as="p" role="body">
                {line}
                {step === "calc" && (
                  <span className={styles.dots} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </FanText>
            </section>
            {entering && (
              <div className={styles.choices}>
                {entering && (
                  <FanAction variant="neutral" href={`/chemi?locale=${locale}`}>
                    {text("later")}</FanAction>
                )}
                <FanAction
                  variant="primary"
                  disabled={entering && !ready}
                  onClick={start}
                >
                  {text(ready && !authenticated ? "loginContinue" : "readFortune")}
                </FanAction>
              </div>
            )}
          </div>
        )}
      </div>
      <FanDialog
        open={sheet === "login"}
        onOpenChange={(open) => !open && setSheet(null)}
        title={text("login")}
        size="sm"
        closeLabel={text("close")}
        primary={{ label: text("loginContinue"), onClick: login }}
      >
        <FanText as="p" role="body">
          <ReadingText id="fortuneLogin" />
        </FanText>
      </FanDialog>
      <BirthSheet
        open={sheet === "birth"}
        busy={birthBusy}
        error={birthError}
        onClose={() => setSheet(null)}
        onSave={saveBirthAndGo}
      />
    </div>
  );
}
