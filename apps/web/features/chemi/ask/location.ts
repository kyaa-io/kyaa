"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useChemiFeatures } from "@/features/chemi/domain/features";
import { ASK_REACTIONS, ASK_TOPICS, type AskReaction, type AskTopic } from "./lines";

/**
 * 질문하기 단계는 주소에 둔다(L133): 뒤로 가기는 한 단계만 돌아가고, 새로 고쳐도 같은 단계가 열린다.
 * ask=topic(주제 고르기) · write(질문 쓰기, at=주제) · result(결과 화면에서 온 질문 쓰기, '이 결과' 칩) · answer(답, aq=질문 번호) · follow(이어 묻기, aq=질문 번호)
 * 답을 듣고 고른 반응은 av 에 둔다: 새로 고치거나 다시 열어도 그 반응과 그에 맞춘 이어 묻기 예시 순서가 남는다.
 */
export type AskLocation =
  | { step: "topic" }
  | { step: "result" }
  | { step: "write"; topic: AskTopic }
  | { step: "answer" | "follow"; thread: string; react?: AskReaction };

const EVENT = "chemi-ask-navigation";
/**
 * 쓰던 질문이 있을 때 첫 단계 위에 한 칸 더 쌓는 기록(떠나기 확인용). 이 칸은 바로 아래 칸을 베낀 보이지 않는 칸이다.
 * 뒤로 가기로 이 칸에서 아래 칸으로 내려올 때 쓰던 글이 있으면 확인을 띄우는 것 말고는, 모든 이동이 이 칸이 없을 때와 똑같다.
 * askGo 는 이 칸을 따로 다루지 않는다: 나아가기(push)는 그 위에 보통처럼 쌓고, 단계 바꾸기(replace)는 지금 칸의 주소만 바꾼다.
 * 그래서 이 칸이 사라지는 곳은 뒤로 가기 하나뿐이고, 판단도 useAskLeaveGuard 한 곳에서 한다.
 */
export const ASK_GUARD = "chemiAskGuard";
/** 확인 칸 바로 아래 칸에 두는 같은 표. 뒤로 가기가 여러 칸을 한 번에 건너뛰었을 때 엉뚱한 칸을 고치지 않게 한다. */
const ASK_GUARD_BASE = "chemiAskGuardBase";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parse(search: string): AskLocation | null {
  const params = new URLSearchParams(search);
  const step = params.get("ask");
  const thread = params.get("aq") ?? "";
  const topic = params.get("at") as AskTopic;
  if (step === "topic" || step === "result") return { step };
  if (step === "write" && ASK_TOPICS.includes(topic)) return { step, topic };
  if ((step === "answer" || step === "follow") && uuid.test(thread)) {
    const react = ASK_REACTIONS.find((kind) => kind === params.get("av"));
    return react ? { step, thread, react } : { step, thread };
  }
  return null;
}

function subscribe(notify: () => void) {
  addEventListener("popstate", notify);
  addEventListener(EVENT, notify);
  return () => {
    removeEventListener("popstate", notify);
    removeEventListener(EVENT, notify);
  };
}

export function useAskLocation() {
  const search = useSyncExternalStore(subscribe, () => location.search, () => "");
  const { ask } = useChemiFeatures();
  return ask ? parse(search) : null;
}

/** 질문 단계로 간다. null 이면 질문 화면을 닫고 결과로 돌아간다. */
export function askGo(next: AskLocation | null, mode: "push" | "replace" = "push") {
  const url = new URL(location.href);
  for (const key of ["ask", "at", "aq", "av"]) url.searchParams.delete(key);
  if (next) {
    url.searchParams.set("ask", next.step);
    if (next.step === "write") url.searchParams.set("at", next.topic);
    if (next.step === "answer" || next.step === "follow") {
      url.searchParams.set("aq", next.thread);
      if (next.react) url.searchParams.set("av", next.react);
    }
  }
  const current = (history.state ?? {}) as Record<string, unknown>;
  // 단계 바꾸기는 지금 칸(확인 칸이면 그 표시까지)을 그대로 두고 주소만 바꾼다.
  if (mode === "replace") history.replaceState(current, "", url);
  else {
    // 새 칸에는 확인 칸 표시를 옮기지 않는다. 확인 칸은 아래에 그대로 남아, 뒤로 오면 다시 첫 단계다.
    const { [ASK_GUARD]: _guard, [ASK_GUARD_BASE]: _base, ...kept } = current;
    history.pushState({ ...kept, chemiAsk: ((kept.chemiAsk as number | undefined) ?? 0) + 1 }, "", url);
  }
  dispatchEvent(new Event(EVENT));
}

/**
 * 다른 화면 단계와 질문 화면을 기록 한 칸으로 함께 연다(다시 온 장면의 주 버튼 '질문하기'는 주제 고르기, 더 깊이 결과는 '이 결과' 질문 쓰기).
 * 뒤로 가면 누르기 전 화면이다. params 는 함께 바꿀 주소 값(null 이면 지움), state 는 그 화면이 기록에 두는 값이다.
 */
export function askOpenWith(params: Record<string, string | null>, state: Record<string, unknown>, step: "topic" | "result" = "topic") {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries({ ...params, at: null, aq: null, av: null }))
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  url.searchParams.set("ask", step);
  history.pushState({ ...state, chemiAsk: 1 }, "", url);
  dispatchEvent(new Event(EVENT));
}

/** 한 단계 뒤로. 이 화면이 쌓은 기록이 있으면 브라우저 뒤로 가기와 같은 길로 간다. */
export function askBack() {
  if (history.state?.[ASK_GUARD] || history.state?.chemiAsk) history.back();
  else askGo(null, "replace");
}

/**
 * 쓰던 질문이 있는 채로 첫 단계에서 뒤로 가면(브라우저 뒤로 포함) 바로 나가지 않고 onLeave 로 확인을 띄운다(L133).
 * 첫 단계 위에 같은 주소의 기록 한 칸을 더 쌓아 두고, 뒤로 가기로 그 칸이 사라지면 여기 한 곳에서 정한다.
 * 먼저 아래 칸 주소를 방금 떠난 칸의 주소로 맞춰(칸 위에서 단계를 바꿨을 수 있다) 칸이 없을 때와 같은 자리에 선다.
 * 그다음 쓰던 글이 있으면 확인을 띄우고, 없으면 칸이 없을 때처럼 한 단계 더 뒤로 간다.
 * stepKey 는 단계가 바뀔 때 다시 살피게 하는 값, paused 는 확인 창이 떠 있는 동안 칸을 다시 쌓지 않기 위한 값이다.
 */
export function useAskLeaveGuard({ dirty, paused, stepKey, onLeave }: { dirty: boolean; paused: boolean; stepKey: string; onLeave: () => void }) {
  const latest = useRef({ dirty, onLeave });
  latest.current = { dirty, onLeave };
  // 지금 서 있는 확인 칸의 표와 마지막 주소. 확인 칸 위가 아니면 null.
  const top = useRef<{ mark: unknown; url: string } | null>(null);
  useEffect(() => {
    const sync = () => {
      top.current = history.state?.[ASK_GUARD] ? { mark: history.state[ASK_GUARD], url: location.href } : null;
    };
    const popped = () => {
      const left = top.current;
      sync();
      // 확인 칸에서 바로 아래 칸으로 내려온 뒤로 가기만 다룬다.
      if (!left || top.current || history.state?.[ASK_GUARD_BASE] !== left.mark) return;
      if (left.url !== location.href) {
        history.replaceState(history.state, "", left.url);
        dispatchEvent(new Event(EVENT));
      }
      if (latest.current.dirty) latest.current.onLeave();
      else askBack();
    };
    sync();
    // 캡처 단계로 붙여, 주소를 구독한 화면이 다시 그려지기 전에 먼저 정하게 한다(아래 효과의 막음은 그래도 늦을 때를 위한 것).
    addEventListener("popstate", popped, true);
    addEventListener(EVENT, sync);
    return () => {
      removeEventListener("popstate", popped, true);
      removeEventListener(EVENT, sync);
    };
  }, []);
  useEffect(() => {
    // 첫 단계(쌓은 기록이 하나 이하)일 때만. 두 번째 단계부터는 뒤로 가기가 이미 이전 단계로 돌아간다.
    if (!dirty || paused || ((history.state?.chemiAsk as number | undefined) ?? 0) > 1 || history.state?.[ASK_GUARD]) return;
    // 방금 떠난 확인 칸의 아래 칸이면 popped 가 정한다. 실제 브라우저는 뒤로 가기 이벤트 안에서 화면을 바로 다시 그려
    // 이 효과가 popped 보다 먼저 돌 수 있는데, 여기서 칸을 또 쌓으면 확인 없이 옛 단계에 머문다.
    if (top.current && history.state?.[ASK_GUARD_BASE] === top.current.mark) return;
    const mark = `${Date.now()}-${Math.random()}`;
    const base = { ...history.state };
    history.replaceState({ ...base, [ASK_GUARD_BASE]: mark }, "", location.href);
    history.pushState({ ...base, [ASK_GUARD]: mark }, "", location.href);
    top.current = { mark, url: location.href };
  }, [dirty, paused, stepKey]);
}
