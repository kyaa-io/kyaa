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
/** 쓰던 질문이 있을 때 첫 단계 위에 한 칸 더 쌓는 기록(떠나기 확인용). 뒤로 가면 이 칸만 사라지고 같은 화면이 남는다. */
export const ASK_GUARD = "chemiAskGuard";
/** 떠나기 확인 칸이 가리키는 주소. 칸 위에서 단계만 바꿔(replace) 두면 아래 칸의 주소와 달라지므로, 확인을 띄울 때 이 주소로 맞춘다. */
let guardUrl = "";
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
  const { [ASK_GUARD]: guarded, ...kept } = (history.state ?? {}) as Record<string, unknown>;
  const depth = (kept.chemiAsk as number | undefined) ?? 0;
  // 떠나기 확인 칸 위에서 나아가면 그 칸을 새 단계로 바꿔, 뒤로 가기가 한 번에 한 단계만 돌아가게 한다.
  if (mode === "push" && !guarded) history.pushState({ ...kept, chemiAsk: depth + 1 }, "", url);
  else if (mode === "push") history.replaceState({ ...kept, chemiAsk: depth + 1 }, "", url);
  else {
    // 확인 칸 위에서 단계만 바꿀 때는 칸을 그대로 둔다. 표시만 지우면 단계가 바뀔 때 칸이 하나 더 쌓여 '나가기'가 나가지 못한다.
    history.replaceState(guarded ? { ...kept, [ASK_GUARD]: true } : kept, "", url);
    if (guarded) guardUrl = url.href;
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
 * 첫 단계 위에 같은 주소의 기록 한 칸을 더 쌓아 두고, 뒤로 가기로 그 칸이 사라지면 확인한다. 쓰던 글이 없으면 그대로 한 단계 더 뒤로 간다.
 * stepKey 는 단계가 바뀔 때 다시 살피게 하는 값, paused 는 확인 창이 떠 있는 동안 칸을 다시 쌓지 않기 위한 값이다.
 */
export function useAskLeaveGuard({ dirty, paused, stepKey, onLeave }: { dirty: boolean; paused: boolean; stepKey: string; onLeave: () => void }) {
  const latest = useRef({ dirty, onLeave });
  latest.current = { dirty, onLeave };
  const onTop = useRef(false);
  useEffect(() => {
    const sync = () => {
      onTop.current = Boolean(history.state?.[ASK_GUARD]);
    };
    const popped = () => {
      const was = onTop.current;
      sync();
      if (!was || onTop.current) return;
      if (latest.current.dirty) {
        // 칸 위에서 단계가 바뀌어 있었다면 아래 칸도 그 단계로 맞춰, 확인 창 뒤 화면이 바뀌지 않게 한다.
        if (guardUrl && guardUrl !== location.href) {
          history.replaceState(history.state, "", guardUrl);
          dispatchEvent(new Event(EVENT));
        }
        latest.current.onLeave();
      } else askBack();
    };
    sync();
    addEventListener("popstate", popped);
    addEventListener(EVENT, sync);
    return () => {
      removeEventListener("popstate", popped);
      removeEventListener(EVENT, sync);
    };
  }, []);
  useEffect(() => {
    // 첫 단계(쌓은 기록이 하나 이하)일 때만. 두 번째 단계부터는 뒤로 가기가 이미 이전 단계로 돌아간다.
    if (!dirty || paused || ((history.state?.chemiAsk as number | undefined) ?? 0) > 1) return;
    askGuardPush();
    onTop.current = true;
  }, [dirty, paused, stepKey]);
}

/** 떠나기 확인 칸을 첫 단계 위에 쌓는다. 이미 쌓여 있으면 아무것도 하지 않는다. */
function askGuardPush() {
  if (history.state?.[ASK_GUARD]) return;
  history.pushState({ ...history.state, [ASK_GUARD]: true }, "", location.href);
  guardUrl = location.href;
}
