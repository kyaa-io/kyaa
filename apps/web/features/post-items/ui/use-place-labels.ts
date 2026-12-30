"use client";
import { useMemo } from "react";
import { useAutomaticTranslation } from "@/features/content-safety/ui/use-automatic-translation";
import type { AppLocale } from "@/i18n/locales";
import type { PublicItem } from "../domain/post-items";

/** Place names and areas in the reader's language, for display only: an item stores one wording, so it goes through the same
 * screen translation as the post's caption, and stays as stored when that fails. Maps are still searched with the stored words.
 * Every part of a post passes the post's whole item list, so they share one request. */
export function usePlaceLabels(items: readonly PublicItem[], locale: AppLocale) {
  const texts = useMemo(() => [...new Set(items.flatMap(item => item.category === "place" ? [item.name, item.region ?? ""] : []).filter(Boolean))], [items]);
  const translation = useAutomaticTranslation({ texts, locale, enabled: texts.length > 0 });
  const shown = (text: string) => translation.texts[texts.indexOf(text)] ?? text;
  const label = (item: PublicItem): PublicItem => item.category !== "place" || !translation.showing ? item
    : { ...item, name: shown(item.name), region: item.region && shown(item.region) };
  return { observeElement: translation.observeElement, label };
}
