"use client";

import { useEffect, useRef } from "react";

/**
 * 결과 화면에서 브라우저·모바일 뒤로 가기 = 최애 고르기 화면으로(기획 K-7578e3).
 * 판 중에 쌓아 둔 가드 기록 한 칸이 결과에서도 남아 있어, 뒤로 가면 같은 주소로 popstate 만 오고 화면은 그대로였다.
 * 점수를 저장하는 중(blocked)에는 가드 한 칸을 다시 쌓아 화면에 머문다. 어느 쪽도 끝내기 요청을 새로 보내지 않는다.
 */
export function useResultBack(active: boolean, blocked: boolean, toSelect: () => void, guardKey: string) {
  const latest = useRef({ blocked, toSelect });
  latest.current = { blocked, toSelect };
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
