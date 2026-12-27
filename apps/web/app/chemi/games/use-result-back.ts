"use client";

import { useEffect, useRef } from "react";
import { OVERLAY_HISTORY_KEY } from "@/components/ui/overlay/accessible-overlay";

/**
 * 결과 화면에서 브라우저·모바일 뒤로 가기 = 최애 고르기 화면으로(기획 K-7578e3).
 * 판 중에 쌓아 둔 가드 기록 한 칸이 결과에서도 남아 있어, 뒤로 가면 같은 주소로 popstate 만 오고 화면은 그대로였다.
 * 점수를 저장하는 중(blocked)에는 가드 한 칸을 다시 쌓아 화면에 머문다. 어느 쪽도 끝내기 요청을 새로 보내지 않는다.
 */
export function useResultBack(active: boolean, blocked: boolean, toSelect: () => void, guardKey: string) {
  const latest = useRef({ blocked, toSelect });
  latest.current = { blocked, toSelect };
  const staleChecked = useRef(false);
  // 새로 고침하면 화면은 처음 상태(고르기)로 돌아오는데 holdResultEntry 가 쌓은 가드 칸은 기록 맨 위에 남는다. 그대로 두면 첫 뒤로 가기가
  // 보이는 변화 없이 그 칸만 지운다. 처음 붙을 때 그 칸이 남아 있으면 한 번만 걷어 뒤로 가기가 한 번에 한 단계가 되게 한다.
  // 한도 안내·궁합 결과는 주소로 되살아나지 않아, 처음 붙을 때 가드 칸은 언제나 남은 것이다. 가드 값이 이 칸의 주소일 때만 걷는다:
  // 다른 칸이 상태를 복사해 간 경우(질문하기 단계 등, 주소가 다름)와 게임 판 가드(값 true)는 그대로 둔다.
  useEffect(() => {
    if (staleChecked.current) return;
    staleChecked.current = true;
    if ((history.state as Record<string, unknown> | null)?.[guardKey] === location.href) history.back();
  }, [guardKey]);
  useEffect(() => {
    if (!active) return;
    const back = () => {
      if (latest.current.blocked) {
        history.pushState({ ...history.state, [guardKey]: true }, "", location.href);
        return;
      }
      latest.current.toSelect();
    };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [active, guardKey]);
}

/**
 * 주소가 바뀌지 않는 화면(한도 안내·궁합 결과)에 들어갈 때 같은 주소의 가드 한 칸을 쌓아, 뒤로 가기가 그 앞 화면에서 멈추게 한다.
 * 방금 닫은 시트의 기록 칸이 아직 맨 위이면 그 칸을 가드로 바꾼다: 시트가 닫히며 부르는 뒤로 가기가 가드를 지우지 않게 한다.
 */
export function holdResultEntry(guardKey: string) {
  const state = (history.state ?? {}) as Record<string, unknown>;
  if (state[guardKey]) return;
  const overlays = state[OVERLAY_HISTORY_KEY];
  if (Array.isArray(overlays) && overlays.length > 0) {
    const { [OVERLAY_HISTORY_KEY]: _closed, ...base } = state;
    history.replaceState({ ...base, [guardKey]: location.href }, "", location.href);
    return;
  }
  history.pushState({ ...state, [guardKey]: location.href }, "", location.href);
}
