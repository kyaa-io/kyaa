"use client";
import { FanText } from "@/components/fan-ui/fan-text";
import { originalMarkCopy } from "@/i18n/catalogs/features__content_safety__original";
import { hasHangul } from "@/i18n/hangul";
import type { AppLocale } from "@/i18n/locales";
import styles from "./original-content.module.css";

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
