"use client";
import {useEffect, useState} from "react";
import type {AppLocale} from "@/i18n/locales";
import {RELATIVE_TIME_MAX_DAYS, compactTimeLabel, exactTimeLabel, formatRelativeTime} from "@/i18n/relative-time";

const defaultAbsolute = (value: string, locale: AppLocale, timeZone: string) => exactTimeLabel(value, locale, timeZone);

/** 서버와 첫 렌더는 같은 표기로 두고, 마운트 후 브라우저 시간대를 적용한다. compact 는 댓글 이름 줄의 짧은 시각("3분"·"11/28")이다. */
export function RelativeTime({value, locale, className, absolute = defaultAbsolute, relative = true, compact = false}: {value: string; locale: AppLocale; className?: string; absolute?: (value: string, locale: AppLocale, timeZone: string) => string; relative?: boolean; compact?: boolean}) {
  const [now, setNow] = useState<number | null>(null);
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  useEffect(() => { setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); setNow(Date.now()); }, [value]);
  const exact = exactTimeLabel(value, locale, timeZone);
  if (compact) return <time className={className} dateTime={value} title={exact || undefined}>{compactTimeLabel(value, locale, now ?? Date.parse(value) + RELATIVE_TIME_MAX_DAYS * 86_400_000, timeZone)}</time>;
  const label = now === null || !relative ? null : formatRelativeTime(value, locale, now);
  return <time className={className} dateTime={value} title={exact || undefined}>{label ?? absolute(value, locale, timeZone)}</time>;
}

/** Official feed dates keep their absolute format while using the browser zone. exactTitle keeps the full date and time in title (comment name rows). */
export function AbsoluteTime({value, locale, format, exactTitle = false}: {value: string; locale: AppLocale; format: (value: string, locale: AppLocale, timeZone: string) => string; exactTitle?: boolean}) {
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  useEffect(() => { setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); }, []);
  return <time dateTime={value} title={exactTitle ? exactTimeLabel(value, locale, timeZone) || undefined : undefined}>{format(value, locale, timeZone)}</time>;
}
