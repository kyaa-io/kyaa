"use client";
import { useMemo } from "react";
import { FanText } from "@/components/fan-ui/fan-text";
import { originalMarkCopy } from "@/i18n/catalogs/features__content_safety__original";
import { hasHangul, originalContentProps } from "@/i18n/hangul";
import type { AppLocale } from "@/i18n/locales";
import { useAutomaticTranslation } from "./use-automatic-translation";
import styles from "./original-content.module.css";

export { originalContentProps };

export type OriginalMarkKind = keyof (typeof originalMarkCopy)["ko"];

/** 번역을 보이면 '번역', 한국어가 아닌 화면에 한글 원문을 그대로 두면 '원문', 그 밖은 표식 없음. */
export function originalMarkKind(shown: string, translated: boolean, locale: AppLocale): OriginalMarkKind | null {
  if (translated) return "translated";
  return locale !== "ko" && hasHangul(shown) ? "original" : null;
}

/** `bare`: inside a `FanTag`, which owns the type. Otherwise the shared metadata text role. */
export function OriginalMark({ kind, locale, className, bare = false }: { kind: OriginalMarkKind; locale: AppLocale; className?: string; bare?: boolean }) {
  if (bare) return <span className={className} data-original-mark={kind}>{originalMarkCopy[locale][kind]}</span>;
  return <FanText role="meta" className={[styles.mark, className ?? ""].filter(Boolean).join(" ")} data-original-mark={kind}>{originalMarkCopy[locale][kind]}</FanText>;
}

/**
 * 칸 전체가 링크·버튼이라 '원문 보기'를 둘 수 없는 자리의 외부 원문 한 줄: 선택 언어 번역을 보이고, 번역이 없거나 실패하면 원문이다.
 * 원문 데이터는 바꾸지 않는다. '원문 보기'는 칸을 연 화면(숏폼 보기의 펼친 설명 등)의 `TranslatedText` 가 맡는다.
 */
export function useExternalCaption(text: string, locale: AppLocale) {
  const texts = useMemo(() => [text], [text]);
  // A Korean original on a Korean screen is already in the reader's language: nothing is requested for it.
  const translation = useAutomaticTranslation({ texts, locale, enabled: !(locale === "ko" && hasHangul(text)) });
  const value = translation.showing ? translation.texts[0]! : text;
  const translated = value !== text;
  return { observeElement: translation.observeElement, value, translated, mark: originalMarkKind(value, translated, locale) };
}

/** A single original line shown outside a link or inside one: the chosen language with 번역, or the original with 원문. */
export function OriginalAwareText({ text, locale, className }: { text: string; locale: AppLocale; className?: string }) {
  const caption = useExternalCaption(text, locale);
  return <span data-original-scope=""><span ref={caption.observeElement} translate="no" lang={caption.translated ? locale : undefined} {...originalContentProps(caption.value, locale)}>{caption.value}</span>{caption.mark ? <> <OriginalMark kind={caption.mark} locale={locale} className={className} /></> : null}</span>;
}
