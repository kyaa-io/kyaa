"use client";
import { useRef, type PointerEvent, type MouseEvent, type DragEvent } from "react";

/** `rail`은 마우스로 끌어 옆으로 넘기고(터치는 브라우저 스크롤), `banner`는 좌우 밀기를 한 장 넘기기로 바꾼다. 끈 뒤의 클릭은 막는다. */
export function useHorizontalDrag<T extends HTMLElement>(mode: "rail" | "banner", onSwipe?: (step: number) => void) {
  const drag = useRef<{ x: number; y: number; left: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  return {
    onPointerDown: (event: PointerEvent<T>) => {
      if (event.button !== 0 || (mode === "rail" && event.pointerType !== "mouse")) return;
      suppressClick.current = false;
      drag.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, moved: false };
    },
    onPointerMove: (event: PointerEvent<T>) => {
      const state = drag.current;
      if (!state) return;
      const dx = event.clientX - state.x, dy = event.clientY - state.y;
      if (!state.moved && (Math.abs(dx) <= 8 || Math.abs(dx) <= Math.abs(dy))) return;
      if (!state.moved) event.currentTarget.setPointerCapture?.(event.pointerId);
      state.moved = true;
      if (mode === "rail") { event.preventDefault(); event.currentTarget.scrollLeft = state.left - dx; }
    },
    onPointerUp: (event: PointerEvent<T>) => {
      const state = drag.current;
      if (!state) return;
      const dx = event.clientX - state.x;
      suppressClick.current = state.moved;
      if (mode === "banner" && state.moved && Math.abs(dx) >= 40) onSwipe?.(dx < 0 ? 1 : -1);
      drag.current = null;
    },
    onPointerCancel: () => { drag.current = null; },
    onClickCapture: (event: MouseEvent<T>) => { if (suppressClick.current && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); } suppressClick.current = false; },
    onDragStart: (event: DragEvent<T>) => event.preventDefault(),
  };
}
