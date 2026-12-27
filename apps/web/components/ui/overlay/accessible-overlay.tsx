"use client";

import { createPortal } from "react-dom";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import overlayStyles from "./accessible-overlay.module.css";
import { takeOverlayTrigger } from "./focus-return";

const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const overlayHosts: HTMLElement[] = [];
const originalBodyState = new Map<HTMLElement, { inert: boolean; ariaHidden: string | null }>();
let originalBodyStyle = { overflow: "", position: "", top: "", width: "" };
let lockedScrollY = 0;
// 마지막 입력이 키보드였는지. 열릴 때 초점을 옮기면 브라우저는 입력이 없었던 경우에도 초점 테두리를 그려서, 열린 방식으로 따로 가린다.
let lastInputWasKeyboard = false;
if (typeof document !== "undefined") {
  document.addEventListener("keydown", () => { lastInputWasKeyboard = true; }, true);
  document.addEventListener("pointerdown", () => { lastInputWasKeyboard = false; }, true);
}

function scrollWindowTo(top: number) {
  const scrollTo = window.scrollTo as typeof window.scrollTo & { _isMockFunction?: boolean };
  if (!navigator.userAgent.toLowerCase().includes("jsdom") || scrollTo._isMockFunction) scrollTo.call(window, 0, top);
}

/**
 * 오버레이 기록 항목을 지나가면 Safari가 항목에 저장해 둔 스크롤로 되돌린다. 항목이 body 고정 뒤에 쌓이면 저장값이 0이라
 * 닫는 순간 화면이 맨 위로 올라간다. 지나간 직후(다음 프레임과 150ms 뒤 두 번) 보던 자리에서 벗어나 있으면 그 자리로 돌려놓는다.
 */
let pendingScrollKeep: { frame: number; timer?: number } | null = null;

function cancelScrollKeep() {
  if (!pendingScrollKeep || typeof window === "undefined") return;
  window.cancelAnimationFrame(pendingScrollKeep.frame);
  window.clearTimeout(pendingScrollKeep.timer);
  pendingScrollKeep = null;
}

function keepScrollAfterTraversal(top: number) {
  cancelScrollKeep();
  // 테스트 환경이 먼저 해체되면 늦게 도는 콜백에는 window가 없다.
  const restore = () => {
    if (typeof window === "undefined") return;
    if (Math.abs(window.scrollY - top) > 1) scrollWindowTo(top);
  };
  const pending: { frame: number; timer?: number } = { frame: 0 };
  pending.frame = window.requestAnimationFrame(() => {
    restore();
    if (typeof window === "undefined") return;
    pending.timer = window.setTimeout(() => {
      restore();
      if (pendingScrollKeep === pending) pendingScrollKeep = null;
    }, 150);
  });
  pendingScrollKeep = pending;
}

function syncDocumentIsolation() {
  if (!document.body) return;
  const top = overlayHosts.at(-1);
  if (!top) {
    for (const [element, state] of originalBodyState) {
      element.inert = state.inert;
      state.ariaHidden === null
        ? element.removeAttribute("aria-hidden")
        : element.setAttribute("aria-hidden", state.ariaHidden);
    }
    originalBodyState.clear();
    document.body.style.overflow = originalBodyStyle.overflow;
    document.body.style.position = originalBodyStyle.position;
    document.body.style.top = originalBodyStyle.top;
    document.body.style.width = originalBodyStyle.width;
    scrollWindowTo(lockedScrollY);
    return;
  }

  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (!originalBodyState.has(child)) {
      originalBodyState.set(child, {
        inert: child.inert,
        ariaHidden: child.getAttribute("aria-hidden"),
      });
    }
    // The shared toast layer stays live and clickable above a modal (its close and retry buttons answer the modal's own action).
    const toastLayer = child.childElementCount === 1 && Boolean(child.firstElementChild?.matches("[data-fan-toast-viewport]"));
    const active = child === top || toastLayer;
    child.inert = !active;
    if (active) child.removeAttribute("aria-hidden");
    else child.setAttribute("aria-hidden", "true");
  }
  document.body.style.overflow = "hidden";
  document.body.style.position = "fixed";
  document.body.style.top = `-${lockedScrollY}px`;
  document.body.style.width = "100%";
}

function registerHost(host: HTMLElement) {
  if (overlayHosts.length === 0) {
    originalBodyStyle = {
      overflow: document.body.style.overflow,
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
    };
    lockedScrollY = window.scrollY;
  }
  // 오버레이가 다시 열리면 앞선 닫힘의 스크롤 복원이 새 body 고정과 겹치지 않게 멈춘다.
  cancelScrollKeep();
  overlayHosts.push(host);
  syncDocumentIsolation();
  return () => {
    const index = overlayHosts.lastIndexOf(host);
    if (index >= 0) overlayHosts.splice(index, 1);
    host.remove();
    syncDocumentIsolation();
  };
}

/** history.state 에서 열린 겹친 판 번호를 담는 칸. */
export const OVERLAY_HISTORY_KEY = "__fanOverlays";
let historySequence = 0;

function overlayIdsIn(state: unknown): string[] {
  if (!state || typeof state !== "object") return [];
  const ids = (state as Record<string, unknown>)[OVERLAY_HISTORY_KEY];
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

/**
 * 열린 오버레이마다 같은 주소의 기록 항목을 하나 넣는다. 뒤로가기는 그 항목만 꺼내 오버레이를 닫고 페이지는 그대로 둔다.
 * 다른 방법(X·ESC·배경, 부모가 지움)으로 닫히면 넣은 항목을 되돌린다. 오버레이 안의 링크로 이동했거나 그사이 주소가 바뀌었으면 되돌리지 않는다.
 */
function useOverlayHistoryEntry(open: boolean, closeRef: RefObject<() => void>, navigatingRef: RefObject<boolean>) {
  // React may run the effect's cleanup and body back to back (StrictMode, fast refresh); the entry is undone a tick later only if no re-run follows.
  const heldRef = useRef<{ id: string; href: string; undo?: number } | null>(null);
  useEffect(() => {
    if (!open || typeof window === "undefined" || typeof window.history?.pushState !== "function") return;
    let entry = heldRef.current;
    if (entry?.undo !== undefined) {
      window.clearTimeout(entry.undo);
      entry.undo = undefined;
    } else {
      historySequence += 1;
      entry = { id: `overlay-${historySequence}`, href: window.location.href };
      const base = window.history.state && typeof window.history.state === "object" ? window.history.state as Record<string, unknown> : {};
      window.history.pushState({ ...base, [OVERLAY_HISTORY_KEY]: [...overlayIdsIn(base), entry.id] }, "");
      heldRef.current = entry;
      navigatingRef.current = false;
    }
    const held = entry;
    function handlePopState(event: PopStateEvent) {
      if (overlayIdsIn(event.state).includes(held.id)) return;
      heldRef.current = null;
      keepScrollAfterTraversal(lockedScrollY);
      closeRef.current();
    }
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (heldRef.current !== held) return;
      held.undo = window.setTimeout(() => {
        if (typeof window === "undefined") return;
        if (heldRef.current === held) heldRef.current = null;
        const current = overlayIdsIn(window.history.state);
        if (current.at(-1) !== held.id || window.location.href !== held.href) return;
        if (navigatingRef.current) {
          window.history.replaceState({ ...(window.history.state as Record<string, unknown>), [OVERLAY_HISTORY_KEY]: current.slice(0, -1) }, "");
          return;
        }
        window.addEventListener("popstate", () => keepScrollAfterTraversal(window.scrollY), { once: true });
        window.history.back();
      }, 0);
    };
  }, [closeRef, navigatingRef, open]);
}

function isTopOverlay(host: HTMLElement) {
  return overlayHosts.at(-1) === host;
}

// 끌어내려 닫기(휠·손가락 공통): 이만큼(시트 높이 비율) 내려간 채 놓으면 닫는다(Vaul과 같은 25%).
const PULL_CLOSE_RATIO = 0.25;
// 휠 사이 간격이 이보다 길면 한 동작이 끝난 것으로 본다.
const WHEEL_IDLE_MS = 160;
// 되돌림·닫힘은 DESIGN.md 9절 시트 움직임(`--motion-slow` 200ms, `--motion-easing`)을 따른다. 닫기 타이머가 같은 길이를 기다린다.
const PULL_SETTLE_MS = 200;
const PULL_TRANSITION = "var(--motion-slow, 200ms) var(--motion-easing, cubic-bezier(.2, 0, 0, 1))";
// 손가락을 놓기 직전 속도가 이보다 빠르게 아래로 향하면(px/ms) 25%를 못 넘어도 닫는다(Vaul 0.4).
const FLICK_VELOCITY = 0.4;
// 손가락이 이만큼 움직이기 전에는 끌기인지 누르기인지 정하지 않는다.
const DRAG_SLOP_PX = 6;

/** 대상에서 시트까지 올라가며, 위로 더 스크롤할 수 있는 칸이 하나라도 있으면 true. */
function canScrollUp(target: EventTarget | null, content: HTMLElement) {
  for (let node = target instanceof Element ? target : null; node; node = node.parentElement) {
    if (node instanceof HTMLElement && node.scrollTop > 0) {
      const overflowY = window.getComputedStyle(node).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") return true;
    }
    if (node === content) break;
  }
  return false;
}

/** 글자를 넣거나 값을 끄는 칸에서 시작한 손가락은 그 칸에 맡긴다. */
function isFieldTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']"));
}

function prefersReducedMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 바닥 시트를 끌어내려 닫는다. 손가락(터치·펜)과 PC 휠·트랙패드가 같은 위치·닫힘 경로를 쓴다.
 * - 손가락: 손잡이·머리처럼 스크롤이 없는 곳은 언제나, 스크롤되는 내용은 맨 위일 때만 아래로 끌면 시트가 1:1로 따라온다.
 *   놓을 때 빠르게 튕겼거나 높이의 25% 넘게 내려가 있으면 닫고, 아니면 제자리로 돌아간다. 되돌아가거나 닫히는 중에도 다시 잡을 수 있다.
 * - 휠: 내용이 맨 위일 때 끌어내리는 방향(deltaY < 0)으로 굴리면 따라 내려가고, 휠이 멈췄을 때 같은 25% 기준으로 닫거나 되돌린다.
 * 끄는 동안 배경의 어두움은 남은 높이에 비례해 옅어진다.
 */
function useSheetPullDown(contentRef: RefObject<HTMLElement | null>, host: HTMLElement | null, enabled: boolean, closeRef: RefObject<() => void>) {
  useEffect(() => {
    const content = contentRef.current;
    if (!content || !host || !enabled) return;
    const sheet = content;
    const backdrop = sheet.parentElement;
    const activeHost = host;
    let offset = 0;
    let wheelCanPull = true;
    let idle: number | undefined;
    let settle: number | undefined;
    let closing = false;
    let touch: {
      id: number;
      startY: number;
      startOffset: number;
      state: "pending" | "dragging";
      fromScroller: boolean;
      samples: { y: number; t: number }[];
    } | null = null;

    function place(next: number, animate: boolean) {
      offset = next;
      sheet.style.transition = animate ? `transform ${PULL_TRANSITION}` : "none";
      sheet.style.transform = next > 0 ? `translateY(${next}px)` : "";
      if (next > 0) sheet.dataset.sheetPull = "";
      else delete sheet.dataset.sheetPull;
      if (!backdrop) return;
      backdrop.style.transition = animate ? `background-color ${PULL_TRANSITION}` : "none";
      if (next > 0) {
        const height = sheet.getBoundingClientRect().height || 1;
        const shown = Math.max(0, Math.round((1 - next / height) * 100));
        backdrop.style.backgroundColor = `color-mix(in srgb, var(--color-backdrop) ${shown}%, transparent)`;
      } else {
        backdrop.style.backgroundColor = "";
      }
    }

    /** 놓았을 때: 닫을 만하면 아래로 빼고 닫고, 아니면 제자리로 돌린다. */
    function settleAt(shouldClose: boolean) {
      if (offset <= 0) return;
      const height = sheet.getBoundingClientRect().height;
      if (!shouldClose) {
        place(0, true);
        return;
      }
      closing = true;
      place(Math.max(height, offset), true);
      settle = window.setTimeout(() => {
        settle = undefined;
        closeRef.current();
        // 부모가 닫지 않았으면(바쁨 등) 시트를 제자리로 돌려 화면 밖에 남지 않게 한다.
        closing = false;
        if (sheet.isConnected) place(0, false);
      }, prefersReducedMotion() ? 0 : PULL_SETTLE_MS);
    }

    function pastThreshold() {
      return offset >= sheet.getBoundingClientRect().height * PULL_CLOSE_RATIO;
    }

    function releaseWheel() {
      idle = undefined;
      wheelCanPull = true;
      settleAt(pastThreshold());
    }

    function handleWheel(event: WheelEvent) {
      if (closing || touch?.state === "dragging") {
        event.preventDefault();
        return;
      }
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !isTopOverlay(activeHost)) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? sheet.clientHeight : 1;
      const delta = event.deltaY * unit;
      window.clearTimeout(idle);
      idle = window.setTimeout(releaseWheel, WHEEL_IDLE_MS);
      if (offset === 0) {
        // 이번 동작에서 내용이 먼저 스크롤됐으면(위로 올리다 맨 위에 닿은 관성 포함) 시트를 끌지 않는다.
        if (delta >= 0 || canScrollUp(event.target, sheet)) {
          if (delta !== 0) wheelCanPull = false;
          return;
        }
        if (!wheelCanPull) return;
      }
      event.preventDefault();
      const height = sheet.getBoundingClientRect().height;
      place(Math.min(height, Math.max(0, offset - delta)), false);
    }

    /** 되돌아가거나 빠지는 중이면 지금 보이는 위치에서 멈춰 손가락이 그 자리를 잡게 한다. */
    function catchMidFlight() {
      window.clearTimeout(settle);
      settle = undefined;
      closing = false;
      // 계산된 transform은 matrix(a, b, c, d, x, y) 또는 matrix3d(… 13번째가 y …)로 온다.
      const values = window.getComputedStyle(sheet).transform.match(/^matrix(3d)?\((.+)\)$/);
      const parts = values ? values[2].split(",").map(Number) : [];
      const visible = values ? parts[values[1] ? 13 : 5] : offset;
      place(Number.isFinite(visible) ? Math.max(0, visible) : offset, false);
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.pointerType === "mouse" || touch || !isTopOverlay(activeHost) || isFieldTarget(event.target)) return;
      sheet.removeEventListener("click", swallowClick, { capture: true });
      window.clearTimeout(idle);
      idle = undefined;
      wheelCanPull = true;
      // 마지막 위치 변경이 움직임(되돌림·닫힘)이었으면 아직 날아가는 중일 수 있다.
      if (sheet.style.transition && sheet.style.transition !== "none") catchMidFlight();
      touch = {
        id: event.pointerId,
        startY: event.clientY,
        startOffset: offset,
        state: offset > 0 ? "dragging" : "pending",
        fromScroller: canScrollUp(event.target, sheet),
        samples: [{ y: event.clientY, t: event.timeStamp }],
      };
    }

    function handlePointerMove(event: PointerEvent) {
      if (!touch || event.pointerId !== touch.id) return;
      const travel = event.clientY - touch.startY;
      if (touch.state === "pending") {
        if (Math.abs(travel) < DRAG_SLOP_PX) return;
        // 위로 밀거나, 스크롤된 내용을 아래로 당기면 내용 스크롤에 맡긴다.
        if (travel < 0 || touch.fromScroller || canScrollUp(event.target, sheet)) {
          touch = null;
          return;
        }
        // 누른 자리부터 계산해 시트가 손가락 아래에 그대로 붙어 있게 한다.
        touch.state = "dragging";
      }
      touch.samples.push({ y: event.clientY, t: event.timeStamp });
      if (touch.samples.length > 12) touch.samples.shift();
      const height = sheet.getBoundingClientRect().height;
      place(Math.min(height, Math.max(0, touch.startOffset + event.clientY - touch.startY)), false);
    }

    function handlePointerEnd(event: PointerEvent) {
      if (!touch || event.pointerId !== touch.id) return;
      const ended = touch;
      touch = null;
      if (ended.state !== "dragging") return;
      if (event.type === "pointercancel") {
        settleAt(false);
        return;
      }
      // 끌기로 끝난 손가락이 버튼·행을 누른 것으로 이어지지 않게 다음 클릭 하나를 막는다.
      sheet.addEventListener("click", swallowClick, { capture: true, once: true });
      window.setTimeout(() => sheet.removeEventListener("click", swallowClick, { capture: true }), 400);
      // 놓기 100ms 전 무렵의 위치에서 놓은 위치까지의 속도. 그때 표본이 없으면 그 직전 표본(없으면 맨 처음)을 쓴다 — 멈췄다 놓으면 0에 가깝다.
      let anchor = ended.samples[0];
      for (const sample of ended.samples) if (event.timeStamp - sample.t >= 100) anchor = sample;
      const elapsed = event.timeStamp - anchor.t;
      const velocity = elapsed > 0 ? (event.clientY - anchor.y) / elapsed : 0;
      settleAt(pastThreshold() || (velocity > FLICK_VELOCITY && offset > 0));
    }

    function swallowClick(event: MouseEvent) {
      event.preventDefault();
      event.stopPropagation();
    }

    // 끄는 동안에는 브라우저의 스크롤·iOS 고무줄 튕김을 막는다. iOS는 첫 터치 이동에서 스크롤을 정하므로,
    // 끌기로 이어질 아래쪽 이동(스크롤 맨 위·스크롤 없는 곳)은 끌기가 정해지기 전부터 막는다.
    function handleTouchMove(event: TouchEvent) {
      if (!touch || !event.cancelable) return;
      const point = event.touches[0];
      const pullingFromTop = touch.state === "pending" && Boolean(point) && point.clientY > touch.startY
        && !touch.fromScroller && !canScrollUp(event.target, sheet);
      if (touch.state === "dragging" || pullingFromTop) event.preventDefault();
    }

    sheet.addEventListener("wheel", handleWheel, { passive: false });
    sheet.addEventListener("pointerdown", handlePointerDown);
    sheet.addEventListener("pointermove", handlePointerMove);
    sheet.addEventListener("pointerup", handlePointerEnd);
    sheet.addEventListener("pointercancel", handlePointerEnd);
    sheet.addEventListener("touchmove", handleTouchMove, { passive: false });
    return () => {
      sheet.removeEventListener("wheel", handleWheel);
      sheet.removeEventListener("pointerdown", handlePointerDown);
      sheet.removeEventListener("pointermove", handlePointerMove);
      sheet.removeEventListener("pointerup", handlePointerEnd);
      sheet.removeEventListener("pointercancel", handlePointerEnd);
      sheet.removeEventListener("touchmove", handleTouchMove);
      sheet.removeEventListener("click", swallowClick, { capture: true });
      window.clearTimeout(idle);
      window.clearTimeout(settle);
    };
  }, [closeRef, contentRef, enabled, host]);
}

function isVisibleFocusable(element: HTMLElement) {
  if (element.hidden || element.closest("[hidden], [aria-hidden=\"true\"], [inert]")) return false;
  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  // jsdom has no layout engine, so zero rectangles are meaningful only in a browser.
  const hasLayoutEngine = !navigator.userAgent.toLowerCase().includes("jsdom");
  if (hasLayoutEngine && element.getClientRects().length === 0) return false;
  return true;
}

function focusableWithin(content: HTMLElement) {
  return Array.from(content.querySelectorAll<HTMLElement>(focusableSelector))
    .filter(isVisibleFocusable);
}

export type OverlayVariant = "dialog" | "alert-dialog" | "drawer" | "bottom-sheet";

export type AccessibleOverlayProps = {
  open: boolean;
  children: ReactNode;
  onClose: () => void;
  labelledBy: string;
  describedBy?: string;
  role?: "dialog" | "alertdialog";
  closeOnEscape?: boolean;
  trackHistory?: boolean;
  closeOnBackdrop?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  backdropClassName: string;
  contentClassName: string;
  contentAs?: "aside" | "section";
  busy?: boolean;
  variant?: OverlayVariant;
};

export function AccessibleOverlay({
  open,
  children,
  onClose,
  labelledBy,
  describedBy,
  role = "dialog",
  closeOnEscape = true,
  trackHistory = true,
  closeOnBackdrop = true,
  initialFocusRef,
  backdropClassName,
  contentClassName,
  contentAs = "aside",
  busy = false,
  variant = "dialog",
}: AccessibleOverlayProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const triggerSelectorRef = useRef<string | null>(null);
  const closeRef = useRef(onClose);
  const navigatingRef = useRef(false);

  useLayoutEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useOverlayHistoryEntry(open && trackHistory, closeRef, navigatingRef);
  useSheetPullDown(contentRef, host, variant === "bottom-sheet" && !busy, closeRef);

  useLayoutEffect(() => {
    if (!open) return;
    const rememberedTrigger = takeOverlayTrigger();
    triggerRef.current = rememberedTrigger?.element
      ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    triggerSelectorRef.current = rememberedTrigger?.selector ?? null;
    const nextHost = document.createElement("div");
    nextHost.dataset.overlayHost = "";
    document.body.append(nextHost);
    const unregister = registerHost(nextHost);
    setHost(nextHost);
    return () => {
      unregister();
      setHost(null);
      window.setTimeout(() => {
        if (typeof document === "undefined") return;
        const remembered = triggerRef.current;
        const trigger = triggerSelectorRef.current
          ? document.querySelector<HTMLElement>(triggerSelectorRef.current)
          : remembered?.isConnected
            ? remembered
            : null;
        const top = overlayHosts.at(-1);
        if (trigger && (!top || top.contains(trigger))) trigger.focus();
      }, 250);
    };
  }, [open]);

  useEffect(() => {
    if (!host) return;
    const frame = requestAnimationFrame(() => {
      const content = contentRef.current;
      if (!content) return;
      const preferred = initialFocusRef?.current
        && isVisibleFocusable(initialFocusRef.current)
        ? initialFocusRef.current
        : focusableWithin(content).find((element) => element.hasAttribute("data-autofocus"))
          ?? focusableWithin(content)[0]
        ?? content;
      content.dataset.focusSource = lastInputWasKeyboard ? "keyboard" : "pointer";
      preferred.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [host, initialFocusRef]);

  useEffect(() => {
    if (!host) return;
    const activeHost = host;
    function handleKeyDown(event: KeyboardEvent) {
      if (!isTopOverlay(activeHost)) return;
      if (contentRef.current) contentRef.current.dataset.focusSource = "keyboard";
      if (event.key === "Escape" && closeOnEscape && !busy) {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const content = contentRef.current;
      if (!content) return;
      const focusable = focusableWithin(content);
      if (focusable.length === 0) {
        event.preventDefault();
        content.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && (document.activeElement === first || !content.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !content.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [busy, closeOnEscape, host]);

  if (!open || !host) return null;
  const Content = contentAs;
  // The modal is drawn in <body>, outside the page's fan surface: carry the surface's Korean wrapping contract (globals.css,
  // word-break keep-all) when the page is a fan surface, so a title such as "출석체크" never breaks inside a word. Admin pages stay out.
  const fanSurface = host.ownerDocument.querySelector("[data-fan-surface]:not([data-overlay-root])") !== null;
  return createPortal(
    <div
      className={`${overlayStyles.backdrop} ${backdropClassName}`}
      data-overlay-root=""
      data-fan-surface={fanSurface ? "" : undefined}
      data-variant={variant}
      data-reduced-motion="respect"
      onPointerDown={(event) => {
        if (
          event.target === event.currentTarget
          && closeOnBackdrop
          && !busy
          && isTopOverlay(host)
        ) closeRef.current();
      }}
    >
      <Content
        ref={contentRef as RefObject<HTMLElement>}
        className={contentClassName}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-busy={busy || undefined}
        tabIndex={-1}
        data-overlay-content=""
        data-variant={variant}
        onClickCapture={(event) => {
          const link = (event.target as Element | null)?.closest?.("a[href], [data-overlay-navigates]");
          // A button that moves to another address in code (data-overlay-navigates) counts as a link: going back would cancel it.
          if (link instanceof HTMLAnchorElement ? link.target !== "_blank" && !link.hasAttribute("download") : link) navigatingRef.current = true;
        }}
      >
        {children}
      </Content>
    </div>,
    host,
  );
}

type VariantOverlayProps = Omit<AccessibleOverlayProps, "role" | "variant" | "contentAs">;

export function Dialog(props: VariantOverlayProps) {
  return <AccessibleOverlay {...props} variant="dialog" role="dialog" contentAs="section" />;
}

export function AlertDialog(props: VariantOverlayProps) {
  return <AccessibleOverlay {...props} variant="alert-dialog" role="alertdialog" contentAs="section" closeOnBackdrop={props.closeOnBackdrop ?? false} />;
}

export function Drawer(props: VariantOverlayProps) {
  return <AccessibleOverlay {...props} variant="drawer" role="dialog" contentAs="aside" />;
}

export function BottomSheet(props: VariantOverlayProps) {
  return <AccessibleOverlay {...props} variant="bottom-sheet" role="dialog" contentAs="section" />;
}
