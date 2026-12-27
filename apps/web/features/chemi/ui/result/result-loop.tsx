"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { FanText } from "@/components/fan-ui/fan-text";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { recordChemiResultNext } from "@/features/analytics/client/chemi-next-event";
import {
  contentCells,
  creatorCells,
  entryHref,
  isLoopGame,
  LOOP_CONTENTS,
  loopStateSchema,
  resultHref,
  type LoopContent,
  type LoopCreator,
  type LoopState,
} from "@/features/chemi/domain/result-loop";
import { CHEMI_PASSPORT_DAILY_POINTS } from "@/features/chemi/domain/reward";
import { chemiTabLabel } from "@/features/chemi/ui/copy";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import { resultLoopCopy } from "./result-loop-copy";
import styles from "./result-loop.module.css";

/** 누른 칸을 다음 화면의 결과까지 들고 간다. 같은 탭에서만 읽는다(측정 전용). */
const PENDING_KEY = "kyaa.chemi.next";
type Move = { from: LoopContent | "none"; row: "creator" | "content" | "ask"; to: LoopContent };

/** 질문하기 답 끝의 활동 행(ask-scene)도 같은 방식으로 남겨, 도착한 결과의 이 목록이 `arrive` 를 센다. */
export function rememberMove(move: Move) {
  try { window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(move)); } catch { /* 저장이 막힌 브라우저는 도착만 세지 못한다. */ }
}

/** 방금 도착한 결과가 눌렀던 칸의 콘텐츠면 그 이동을 한 번 돌려준다. */
function takeArrival(content: LoopContent | null): Move | null {
  try {
    const move = JSON.parse(window.sessionStorage.getItem(PENDING_KEY) ?? "null") as Move | null;
    if (!move || move.to !== content || !LOOP_CONTENTS.includes(move.to)) return null;
    window.sessionStorage.removeItem(PENDING_KEY);
    return move;
  } catch {
    return null;
  }
}

/**
 * 결과 끝의 '다른 최애 · 다른 콘텐츠'. 사주·운세·별자리·타로·게임 결과가 함께 쓰며, 주 버튼 아래 마지막 구역이다.
 * `content` 가 null 이면 최애 줄 없이 '케미' 한 칸이 된다(응모 완료처럼 케미 밖의 끝 화면).
 */
export function ResultLoop({ locale, content, character, creators: showCreators = true }: { locale: AppLocale; content: LoopContent | null; character?: string; /** false 면 다른 최애 줄을 그리지 않는다(위에 최애 줄이 이미 있는 결과). */ creators?: boolean }) {
  const { ready, authenticated, user, getAccessToken } = useByUsAuth();
  const copy = resultLoopCopy(locale);
  /** undefined: 읽는 중. null: 읽지 못함(표시 없이 목록만 보인다). */
  const [state, setState] = useState<LoopState | null>();
  const [opening, setOpening] = useState<LoopCreator>();
  const token = useRef(getAccessToken);
  useEffect(() => { token.current = getAccessToken; });

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    void (async () => {
      const access = authenticated ? await token.current() : null;
      const response = await fetch("/api/chemi/loop", {
        headers: access ? { Authorization: `Bearer ${access}` } : {},
        signal: controller.signal,
      });
      const parsed = loopStateSchema.safeParse(response.ok ? await response.json() : null);
      if (!controller.signal.aborted) setState(parsed.success ? parsed.data : null);
    })().catch(() => { if (!controller.signal.aborted) setState(null); });
    return () => controller.abort();
  }, [ready, authenticated, user?.id, content, character]);

  const counted = useRef(false);
  useEffect(() => {
    if (counted.current) return;
    counted.current = true;
    recordChemiResultNext({ step: "view", from: content ?? "none" });
    const arrival = takeArrival(content);
    if (arrival) recordChemiResultNext({ step: "arrive", ...arrival });
  }, [content]);

  // 뒤로 가기로 되살린 화면(bfcache)에서는 칸을 다시 누를 수 있어야 한다.
  useEffect(() => {
    const reset = () => setOpening(undefined);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  if (state === undefined) return null;
  const data = state ?? undefined;
  const creators = content && showCreators ? creatorCells(content, character, data) : [];
  const contents = contentCells(content, data, data?.matchAvailable ?? true);

  function open(row: Move["row"], to: LoopContent) {
    const move: Move = { from: content ?? "none", row, to };
    rememberMove(move);
    recordChemiResultNext({ step: "open", ...move });
  }

  /**
   * 칸은 새 문서로 연다. 놀이 화면은 주소를 처음 한 번만 읽어서, 같은 놀이로 가는 앱 안 이동은 지금 결과가 남는다.
   * 새 탭으로 여는 누름은 브라우저에 맡긴다.
   */
  const newTab = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  function openContent(event: MouseEvent, to: LoopContent, href: string) {
    if (newTab(event)) return;
    event.preventDefault();
    open("content", to);
    window.location.assign(href);
  }

  /**
   * 다른 최애는 한 번 눌러 바로 결과를 연다. 풀이는 서버가 그날 저장한 것을 돌려주고 그 최애의 보상을 확인한다.
   * 만들지 못하면(생일 없음·로그인 만료 등) 그 콘텐츠의 입장 화면이 이어서 안내한다.
   */
  async function openCreator(event: MouseEvent, creator: LoopCreator) {
    if (!content || newTab(event)) return;
    event.preventDefault();
    if (opening) return;
    setOpening(creator);
    open("creator", content);
    let href = entryHref(content, locale, creator);
    if (!isLoopGame(content) && authenticated) try {
      const response = await fetch("/api/chemi/readings", {
        method: "POST",
        headers: { Authorization: `Bearer ${await token.current()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ content, kind: content === "saju" ? "first" : "daily", character: creator }),
      });
      const body = (await response.json()) as { readingId?: unknown };
      if (response.ok && typeof body.readingId === "string") href = resultHref(content, locale, creator, body.readingId);
    } catch {
      // 입장 화면으로 간다.
    }
    window.location.assign(href);
  }

  return (
    <div className={styles.loop} data-result-loop="">
      {content && creators.length > 0 && (
        <LoopRow locale={locale} title={copy.creators} name="creators">
          {creators.map(({ creator, seen, points }) => (
            <li data-row="" key={creator}>
              <Link
                prefetch={false}
                className={styles.cell}
                href={entryHref(content, locale, creator)}
                aria-busy={opening === creator || undefined}
                onClick={(event) => void openCreator(event, creator)}
              >
                <img className={styles.face} src={`/chemi/grow/face-${creator}-v1.webp`} width={64} height={64} alt="" />
                <FanText role="label">{creatorName(creator, locale)}</FanText>
                {seen && <FanText role="meta">{isLoopGame(content) ? copy.played : copy.seen}</FanText>}
                {points && <EarnBadge variant="inline" size="sm" locale={locale} points={CHEMI_PASSPORT_DAILY_POINTS} />}
              </Link>
            </li>
          ))}
        </LoopRow>
      )}
      {contents.length > 0 && (
        <LoopRow locale={locale} title={content ? copy.contents : chemiTabLabel(locale)} name="contents">
          {contents.map((cell) => {
            // 오늘 본 풀이는 그 최애의 저장된 결과로 바로 간다.
            const href = cell.saved
              ? resultHref(cell.content, locale, cell.saved.character, cell.saved.readingId)
              : entryHref(cell.content, locale, character);
            return (
              <li data-row="" key={cell.content}>
                <Link prefetch={false} className={styles.cell} href={href} onClick={(event) => openContent(event, cell.content, href)}>
                  <img className={styles.thumb} src={`/chemi/thumb-${cell.thumb}-128-v2.webp`} width={64} height={64} alt="" />
                  <FanText role="label">{copy.names[cell.content]}</FanText>
                  {cell.done && <FanText role="meta">{isLoopGame(cell.content) ? copy.played : copy.seen}</FanText>}
                </Link>
              </li>
            );
          })}
        </LoopRow>
      )}
    </div>
  );
}

function LoopRow({ locale, title, name, children }: { locale: AppLocale; title: string; name: string; children: ReactNode }) {
  return (
    <section className={styles.section} data-result-loop-row={name}>
      <FanHeading as="h2">{title}</FanHeading>
      <FanScrollRow locale={locale} label={title} className={styles.row}>{children}</FanScrollRow>
    </section>
  );
}
