"use client";

import { dailyGameLimit } from "../daily-limit";

import { runDateLabel } from "@/features/chemi/i18n/calendar-label";
import { rankName } from "@/features/chemi/games/rank-name";
import type { ReactNode } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanText } from "@/components/fan-ui/fan-text";
import { fill, type RunCopy } from "./copy";
import { ART } from "./render";
import { characters, Ranking, Scene, SELECT_PROPS, type Challenge, type Character, type Rank } from "./shared";
import { Legend } from "./track";
import { CourseEntry } from "./map/course-entry";
import styles from "./run.module.css";

/** 숫자를 모르는 동안 같은 줄 높이만 지킨다(보이지 않는 공백 한 칸). */
const PENDING_LINE = "\u00a0";

/** Choose screen: roster, map preview, this week's ranking and the one start button. */
export function SelectStage({ character, pickDisabled, onPick, copy, locale, names, rows, loaded, loading, footer, challenge, waiting, spent, startLabel, startDisabled, onStart, onAllRanks, errorLine, reminder, freeLimit, limitPending }: {
  character: Character; pickDisabled: boolean; onPick: (who: Character) => void; copy: RunCopy; locale: string; names: Record<Character, string>; rows: Rank[]; loaded: boolean; loading: boolean; footer: string;
  challenge?: Challenge; waiting: boolean; spent: boolean; startLabel: ReactNode; startDisabled: boolean; onStart: () => void; onAllRanks: () => void;
  errorLine: ReactNode; reminder: ReactNode; freeLimit?: number; /** 로비 조회가 끝나기 전: 하루 무료 판 수를 아직 모른다. 자리만 지킨다. */ limitPending?: boolean;
}) {
  // 시작 문구의 '남은 판'은 버튼 위 한 줄로 따로 낸다(ja 는 가운뎃점 '・'로 잇는다). 그 줄 자리는 로그인 확인 전·응답 전·추가 판 버튼·판을 다 쓴 뒤에도 늘 둔다.
  const [action, remaining] = typeof startLabel === "string" ? startLabel.split(/ · |・/) : [startLabel, undefined];
  const remainingLine = (text?: string) => <FanText as="p" role="meta" className={styles.ctaLine} aria-hidden={text ? undefined : true}>{text || PENDING_LINE}</FanText>;
  const number = new Intl.NumberFormat(locale);
  // One course a day, the same for everyone, changing at midnight in Korea.
  const today = runDateLabel(locale, new Date());
  return <div className={styles.select}>
    <ul className={styles.picks} aria-label={copy.title}>
      {characters.map((who) => <li data-row="" key={who} data-who={who} data-on={who === character}>
        <FanAction variant="text" className={styles.pickButton} ariaLabel={names[who]} disabled={pickDisabled} aria-pressed={who === character} onClick={() => onPick(who)} />
        <img src={`${ART}/face-${who}-v1.png`} alt="" />
        {who === character && <FanText role="label" className={styles.cursor}>1P</FanText>}
        <FanText role="label" className={styles.pickName}>{names[who]}</FanText>
      </li>)}
    </ul>
    <section className={styles.stageCard}>
      <div className={styles.scene}>
        <Scene character={character} pose="ready" props={SELECT_PROPS} floor={20} label={`${names[character]} · ${copy.map}`} />
        <FanText role="label" className={styles.course}>{fill(copy.course, { date: today })}</FanText>
      </div>
      <div className={styles.strip}>
        <FanText role="item">{names[character]}</FanText>
        <FanText role="meta">{copy.map}</FanText>
        {challenge && <FanText role="meta" className={styles.record}>{copy.record} · {rankName(challenge.nickname, locale)} {fill(copy.points, { n: number.format(challenge.score) })}</FanText>}
      </div>
      <div className={styles.how}><Legend copy={copy} layout="list" /></div>
    </section>
    <div className={styles.side}>
      {/* 랭킹 자리는 가장 긴 경우(상위 5 + 내 줄 묶음 + 아래 두 줄) 높이로 지켜, 빈 랭킹이 오든 내 줄이 붙든 시작 버튼이 움직이지 않는다. */}
      <div className={styles.rankSlot}><Ranking lobby rows={rows} loaded={loaded} loading={loading} copy={copy} locale={locale} names={names} near onAll={onAllRanks} footer={footer} /></div>
      <div className={styles.sideLegend}><Legend copy={copy} layout="list" /></div>
      <div className={styles.cta}>
        <FanText as="p" role="meta" className={styles.ctaLine}>{limitPending ? PENDING_LINE : dailyGameLimit(locale, freeLimit)}</FanText>
        {errorLine}
        {waiting ? !errorLine && <>{remainingLine()}<FanSkeleton shape="block" className={styles.ctaSkeleton} /></> : spent ? <>
          {/* 판을 다 쓰면 '남은 판' 줄 자리에 그 사실을 적고, 버튼 자리는 알림 버튼이 없어도 같은 높이로 둔다. */}
          <FanText as="p" role="item" className={styles.ctaDone}>{copy.done}</FanText>
          <div className={styles.ctaHold}>{reminder}</div>
        </> : <>{remainingLine(remaining)}<FanAction variant="primary" fullWidth disabled={startDisabled} onClick={onStart}>{action}</FanAction></>}
      </div>
      <CourseEntry locale={locale} />
    </div>
  </div>;
}
