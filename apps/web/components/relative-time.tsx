"use client";
import {useEffect, useState} from "react";
import type {AppLocale} from "@/i18n/locales";
import {RELATIVE_TIME_MAX_DAYS, compactTimeLabel, exactTimeLabel, formatRelativeTime} from "@/i18n/relative-time";

const defaultAbsolute = (value: string, locale: AppLocale, timeZone: string) => exactTimeLabel(value, locale, timeZone);

/** 서버와 첫 렌더는 같은 표기로 두고, 마운트 후 브라우저 시간대를 적용한다. */
export function RelativeTime({value, locale, className, absolute = defaultAbsolute, relative = true}: {value: string; locale: AppLocale; className?: string; absolute?: (value: string, locale: AppLocale, timeZone: string) => string; relative?: boolean}) {
  const [now, setNow] = useState<number | null>(null);
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  useEffect(() => { setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); setNow(Date.now()); }, [value]);
  const exact = exactTimeLabel(value, locale, timeZone);
  const label = now === null || !relative ? null : formatRelativeTime(value, locale, now);
  return <time className={className} dateTime={value} title={exact || undefined}>{label ?? absolute(value, locale, timeZone)}</time>;
}

/**
 * 댓글·답글 이름 줄의 짧은 시각(팬 글·응원 답글·모임·공지 댓글이 모두 이것을 쓴다): 7일 안 "3분"·"2시간"·"3일", 그 뒤 숫자 날짜 "11/28"·"25.11.28".
 * 전체 시각은 title 과 dateTime 에 남긴다. 서버와 첫 렌더는 날짜로 두고 마운트 후 지금 시각과 브라우저 시간대를 적용한다.
 */
export function CommentTime({value, locale}: {value: string; locale: AppLocale}) {
  const [now, setNow] = useState<number | null>(null);
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  useEffect(() => { setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); setNow(Date.now()); }, [value]);
  return <time dateTime={value} title={exactTimeLabel(value, locale, timeZone) || undefined}>{compactTimeLabel(value, locale, now ?? Date.parse(value) + RELATIVE_TIME_MAX_DAYS * 86_400_000, timeZone)}</time>;
}

/** Official feed dates keep their absolute format while using the browser zone. */
export function AbsoluteTime({value, locale, format}: {value: string; locale: AppLocale; format: (value: string, locale: AppLocale, timeZone: string) => string}) {
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  useEffect(() => { setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); }, []);
  return <time dateTime={value}>{format(value, locale, timeZone)}</time>;
}
