"use client";

import { useEffect, type RefObject } from "react";

/**
 * 화면 아래에 떠 있는(position: fixed) 줄이 푸터 마지막 줄을 덮지 않게 한다.
 * 줄이 화면에 있는 동안 그 높이를 `--fan-sticky-bar-clearance` 로 올리고, 셸(`fan-app-shell.module.css`)이
 * 푸터 뒤에 그 높이만큼 빈 칸을 둔다. 줄이 여럿이면 가장 높은 것만 쓰고, 줄이 없으면 변수가 없어져 빈 칸도 없다.
 */
const bars = new Map<HTMLElement, number>();

function publish() {
  const root = document.documentElement;
  const height = Math.max(0, ...bars.values());
  if (height > 0) {
    root.style.setProperty("--fan-sticky-bar-clearance", `${height}px`);
    root.dataset.fanStickyBar = "";
  } else {
    root.style.removeProperty("--fan-sticky-bar-clearance");
    delete root.dataset.fanStickyBar;
  }
}

export function useStickyBarClearance(ref: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    const bar = ref.current;
    if (!active || !bar) return;
    const measure = () => {
      bars.set(bar, Math.ceil(bar.getBoundingClientRect().height));
      publish();
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return () => { bars.delete(bar); publish(); };
    }
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      bars.delete(bar);
      publish();
    };
  }, [ref, active]);
}
