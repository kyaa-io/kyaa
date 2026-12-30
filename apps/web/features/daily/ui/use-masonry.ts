"use client";
import { useEffect, useRef } from "react";

const GAP = 24;

/** From 768px the list is a grid where the next post goes to the shortest column; the DOM keeps newest first. Below that the list is one column as it is. */
export function useMasonry() {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const mid = window.matchMedia("(min-width: 48rem)"), wide = window.matchMedia("(min-width: 64rem)");
    const place = () => {
      const cards = [...list.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child.dataset.dailyPost !== undefined);
      if (!mid.matches) { delete list.dataset.masonry; for (const card of cards) { card.style.gridColumn = ""; card.style.gridRow = ""; } return; }
      list.dataset.masonry = "";
      const tops = new Array<number>(wide.matches ? 4 : 3).fill(0);
      for (const card of cards) {
        const column = tops.indexOf(Math.min(...tops)), height = Math.ceil(card.offsetHeight);
        card.style.gridColumn = String(column + 1);
        card.style.gridRow = `${tops[column]! + 1} / span ${height}`;
        tops[column]! += height + GAP;
      }
    };
    const sizes = new ResizeObserver(place);
    const watch = () => { sizes.disconnect(); for (const child of list.children) sizes.observe(child); place(); };
    const children = new MutationObserver(watch);
    children.observe(list, { childList: true });
    watch();
    mid.addEventListener("change", place); wide.addEventListener("change", place);
    return () => { sizes.disconnect(); children.disconnect(); mid.removeEventListener("change", place); wide.removeEventListener("change", place); };
  }, []);
  return ref;
}
