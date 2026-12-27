"use client";

import { VacantRank } from "@/features/chemi/games/vacant-rank";
import { rankName } from "@/features/chemi/games/rank-name";
import type { GamePlayers } from "@/features/chemi/games/players";
import { RankAvatar } from "@/features/chemi/games/rank-initial";
import { useEffect, useRef } from "react";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import { FanText } from "@/components/fan-ui/fan-text";
import { fill, type RunCopy } from "./copy";
import { getMatchCopy } from "../match/copy";
import { drawScene, pixelScale, loadArt, type PropName, type POSE } from "./render";
import styles from "./run.module.css";

export const characters = ["changha", "elina", "yuna"] as const;
export type Character = (typeof characters)[number];

export type Rank = { place: number; avatarUrl?: string | null; nickname: string; character: Character; score: number; isMe: boolean };
export type Lobby = { extraCost: number; /** 상한이 있는 날(이전 약관)에 남은 추가 판. 상한이 없으면 null. */ extraRemaining?: number | null; freeRemaining: number; freeLimit?: number; ranking: Rank[]; sound: boolean; /** 오늘 · 이번 주 · 지금까지 끝낸 사람 수(chemi_game_players). 못 읽으면 null. */ participation?: GamePlayers | null; best: number; points: number; previous?: { place: number; score: number } | null };
export type Result = { score: number; exp: number; shareId?: string; title?: number | null };
export type Challenge = { score: number; avatarUrl?: string | null; nickname: string; available: boolean; ranking?: Rank[] };
export type Stage = "select" | "run" | "result";
export const SELECT_PROPS: readonly (readonly [PropName, number])[] = [["leaves", 0.04], ["cone", 0.7], ["mailbox", 0.82]];

/** `street`: a content course's street picture drawn behind the runner instead of the far street. */
export function Scene({ resultScene = false, character, pose, props = [], floor, label, street }: { resultScene?: boolean; character: Character; pose: keyof typeof POSE; props?: readonly (readonly [PropName, number])[]; floor: number; label: string; street?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const box = node.parentElement!;
    let active = true;
    const backdrop = street ? new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(Error("RUN_ART"));
      image.src = street;
    }) : Promise.resolve(undefined);
    function paint() {
      void Promise.all([loadArt(character), backdrop]).then(([art, image]) => {
        if (!active) return;
        const scale = pixelScale(innerWidth >= 1024 && !resultScene ? 4 : 2);
        node.width = Math.ceil(box.clientWidth / scale);
        node.height = Math.ceil(box.clientHeight / scale);
        node.style.width = `${node.width * scale}px`;
        node.style.height = `${node.height * scale}px`;
        drawScene(node.getContext("2d")!, art, node, pose, props, floor, resultScene, image);
        node.dataset.painted = "true";
      }).catch(() => {});
    }
    const observer = new ResizeObserver(paint);
    observer.observe(box);
    return () => { active = false; observer.disconnect(); };
  }, [character, pose, props, floor, resultScene, street]);
  return <canvas ref={canvas} role="img" aria-label={label} />;
}

export function Ranking({ rows, loaded, loading = false, copy, locale, names, near, lobby = false, onAll, footer }: {
  rows: Rank[]; loaded: boolean; loading?: boolean; copy: RunCopy; locale: string; names: Record<Character, string>; near: boolean; lobby?: boolean; onAll?: () => void; footer?: string;
}) {
  const number = new Intl.NumberFormat(locale);
  const me = rows.find((row) => row.isMe);
  const limit = lobby ? 5 : 3;
  const places = loaded ? rows.filter((row) => row.place <= limit).map((row) => row.place) : loading ? Array.from({ length: limit }, (_, i) => i + 1) : [];
  const around = me && me.place > limit ? rows.filter((row) => row.place > limit && Math.abs(row.place - me.place) <= 1) : [];
  const above = me && rows.find((row) => row.place === me.place - 1);
  const line = (row: Rank | undefined, key: string, slot?: "near", place?: number) => row ? (
    <li data-row="" key={key} data-me={row.isMe} data-slot={slot && !row.isMe ? "near" : undefined} data-top={row.place <= 3}>
      <FanText role="label" className={styles.place}>{row.place}</FanText>
      <FanText role="label" className={styles.avatar} aria-hidden="true"><RankAvatar url={row.avatarUrl} /></FanText>
      <FanText role="item" className={styles.who}>{rankName(row.nickname, locale, row.place)}{row.isMe && ` (${copy.me})`}</FanText>
      <FanText role="meta">{names[row.character]}</FanText>
      <FanText role="item">{number.format(row.score)}</FanText>
    </li>
  ) : loaded ? null : <li data-row="" key={key} data-empty="true" data-slot={slot} aria-hidden={place ? undefined : true}>
    {place && <VacantRank place={place} label={getMatchCopy(locale).vacant} avatarClassName={styles.avatar} />}
    {!place && loading && <FanSkeleton className={styles.rowSkeleton} />}
  </li>;
  return <section className={styles.rank} aria-label={copy.ranking} aria-busy={loading}>
    <header>
      <FanHeading as="h2">{copy.ranking}</FanHeading>
      {onAll && rows.length > 0 && <FanSectionLink onClick={onAll}>{copy.allRanks}</FanSectionLink>}
    </header>
    {loaded && rows.length === 0 ? <FanText as="p" role="meta" className={styles.rankEmpty}>{getMatchCopy(locale).emptyRanking}</FanText> : <ol>
      {places.map((place) => line(loaded ? rows.find((row) => row.place === place) : undefined, `top${place}`, undefined, loaded ? place : undefined))}
      {near && around.length > 0 && <>
        <li data-row="" data-gap="true" data-slot="near" aria-hidden="true">{me && me.place > limit + 2 && <FanText role="meta">···</FanText>}</li>
        {(!lobby || me!.place > limit + 1) && line(around.find((row) => row.place === me!.place - 1), "near0", "near")}
        {line(around.find((row) => row.isMe), "mine")}
        {line(around.find((row) => row.place === me!.place + 1), "near1", "near")}
      </>}
    </ol>}
    {/* 기록이 없으면 빈 상태 문구는 줄 자리(넓은 화면에서 늘어난 가운데 칸)의 가운데에 서고, 아래 칸은 참여자 수·지난주 순위가 있을 때만 남는다. */}
    {(rows.length > 0 || !loaded || footer) && <footer>
      {above && near && <FanText role="meta" className={styles.above}><span>{fill(copy.above, { name: rankName(above.nickname, locale, above.place) })}</span><b>{fill(copy.points, { n: number.format(above.score - me!.score) })}</b></FanText>}
      {footer && <FanText role="meta">{footer}</FanText>}
    </footer>}
  </section>;
}

