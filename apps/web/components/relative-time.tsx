"use client";
import {useEffect, useState, useSyncExternalStore} from "react";
import type {AppLocale} from "@/i18n/locales";
import {compactDateLabel, compactTimeLabel, exactTimeLabel, formatRelativeTime} from "@/i18n/relative-time";
import numberStyles from "./fan-ui/fan-number.module.css";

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

const neverChanges = () => () => {};

/**
 * 댓글·답글 이름 줄의 짧은 시각(팬 글·응원 답글·모임·공지 댓글이 모두 이것을 쓴다): 7일 안 "3분"·"2시간"·"3일", 그 뒤 숫자 날짜 "11/28"·"25.11.28".
 * 전체 시각은 title 과 dateTime 에 남기고, 화면 읽기에는 짧은 글자 대신 전체 시각을 읽힌다(짧은 글자는 aria-hidden, 전체 시각은 숨긴 글자). 브라우저에서 새로 그리는 목록은 첫 렌더부터 지금 시각과 브라우저 시간대를 쓴다.
 * 서버 HTML 과 그것을 이어받는 첫 렌더는 지금 시각을 모르므로 연도를 붙인 숫자 날짜("25.11.28")로 두고 바로 뒤에 짧게 바꾼다.
 */
export function CommentTime({value, locale}: {value: string; locale: AppLocale}) {
  const inBrowser = useSyncExternalStore(neverChanges, () => true, () => false);
  const [now] = useState(Date.now);
  const timeZone = inBrowser ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" : "Asia/Seoul";
  const exact = exactTimeLabel(value, locale, timeZone);
  return <time dateTime={value} title={exact || undefined}><span aria-hidden="true">{inBrowser ? compactTimeLabel(value, locale, now, timeZone) : compactDateLabel(value, locale, null, timeZone)}</span><span className={numberStyles.srOnly}>{exact}</span></time>;
}

/** Official feed dates keep their absolute format while using the browser zone. */
export function AbsoluteTime({value, locale, format}: {value: string; locale: AppLocale; format: (value: string, locale: AppLocale, timeZone: string) => string}) {
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  useEffect(() => { setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); }, []);
  return <time dateTime={value}>{format(value, locale, timeZone)}</time>;
}
