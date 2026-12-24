"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefCallback } from "react";

/** How long one row stays open on its own, and how far the second list is shifted so the two lists never change in the same instant. */
export const RANK_AUTO_STEP_MS = 4000;
export const RANK_AUTO_STAGGER_MS = RANK_AUTO_STEP_MS / 2;

type AutoCycle = {
  /** The keys of the rows that take turns, in list order (the first is open to begin with). Fewer than two keys: nothing cycles, the first key is simply open. */
  keys: readonly string[];
  /** Time before the first change, so a second list can run half a step behind the first. */
  firstDelayMs?: number;
  stepMs?: number;
};

const reducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One open row at a time. The key is the row's identity (creator slug, fan row key), not its place, so a re-read that reorders the list keeps the same row open.
 * The same key again closes it; another key moves the opening there.
 *
 * With `auto` the first row starts open and the opening moves to the next row every few seconds, then back to the first. The cycle stops for good as soon as the reader taps a row
 * (what the reader opened or closed stays); it waits while a mouse is over the list or focus is inside it, while the list is off screen or the tab is hidden, and it never runs
 * under reduced motion (the first row is just open). The list's element takes `listRef` and the pointer/focus handlers in `holdProps`. */
export function useRankExpand(auto?: AutoCycle) {
  const keys = auto?.keys;
  const count = keys?.length ?? 0;
  const stepMs = auto?.stepMs ?? RANK_AUTO_STEP_MS;
  const firstDelayMs = auto?.firstDelayMs ?? stepMs;
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState<{ key: string | null } | null>(null);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(true);
  const [still, setStill] = useState(false);
  const element = useRef<Element | null>(null);
  /** The shifted first delay is for the first change only; every later row, including the lap back to the first, takes a full step. */
  const moved = useRef(false);

  const autoKey = !touched && keys && count > 0 ? keys[step % count] ?? null : null;
  const openKey = touched ? touched.key : autoKey;
  const openRef = useRef<string | null>(null);
  openRef.current = openKey;
  const toggle = useCallback((key: string) => setTouched({ key: openRef.current === key ? null : key }), []);

  const cycling = !touched && count > 1 && !still;
  const running = cycling && !held && visible;
  // A change of the list (another period, a re-read with fewer rows) starts over from the first row.
  useEffect(() => { setStep(0); }, [count]);
  useEffect(() => {
    if (!auto) return;
    setStill(reducedMotion());
    const observed = { current: true };
    const onVisibility = () => setVisible(document.visibilityState !== "hidden" && observed.current);
    const node = element.current;
    let observer: IntersectionObserver | undefined;
    if (node && typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver((entries) => {
        observed.current = entries[entries.length - 1]?.isIntersecting ?? true;
        setVisible(document.visibilityState !== "hidden" && observed.current);
      });
      observer.observe(node);
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [!!auto, count > 0]);
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => { moved.current = true; setStep((current) => (current + 1) % count); }, moved.current ? stepMs : firstDelayMs);
    return () => clearTimeout(timer);
  }, [running, step, count, stepMs, firstDelayMs]);

  // While the cycle runs, the list keeps the height of the tallest open row it has shown (rows differ by a line of platforms), so what is below it does not move each step.
  // The height is kept for the number of rows the list has now: the more/less button of the board changes that number, and the room of ten rows must not stay under five
  // (after "less" the list is as tall as the five rows were), nor be learned again lap by lap when the five come back.
  // A tap, one row, reduced motion or a resize lets go of all of it: the list is then as tall as what is open.
  const reserved = useRef(new Map<number, number>());
  useLayoutEffect(() => {
    const node = element.current as HTMLElement | null;
    if (!node) return;
    if (!auto || !cycling) { reserved.current.clear(); node.style.minHeight = ""; return; }
    const rows = node.childElementCount;
    const known = reserved.current.get(rows) ?? 0;
    node.style.minHeight = known ? `${known}px` : "";
    const height = node.getBoundingClientRect().height;
    if (height > known) { reserved.current.set(rows, height); node.style.minHeight = `${height}px`; }
  });
  useEffect(() => {
    if (!cycling) return;
    const release = () => { reserved.current.clear(); if (element.current) (element.current as HTMLElement).style.minHeight = ""; };
    window.addEventListener("resize", release);
    return () => window.removeEventListener("resize", release);
  }, [cycling]);

  const listRef: RefCallback<Element> = useCallback((node) => { element.current = node; }, []);
  const holdProps = auto ? {
    onPointerEnter: (event: { pointerType: string }) => { if (event.pointerType === "mouse") setHeld(true); },
    onPointerLeave: (event: { pointerType: string }) => { if (event.pointerType === "mouse") setHeld(false); },
    onFocus: () => setHeld(true),
    onBlur: () => setHeld(false),
  } : {};
  return { openKey, toggle, listRef, holdProps, /** True while the open row was opened by the cycle, not by the reader. */ autoOpen: autoKey !== null && autoKey === openKey };
}
