import type {AppLocale} from "./locales";
import {justNowLabel} from "./catalogs/common__relative-time";

/** 이 일수 이상 지난 시각은 상대 표기 대신 기존 절대 날짜 표기를 쓴다. */
export const RELATIVE_TIME_MAX_DAYS = 7;
/** 서버·브라우저 시계 차이로 생기는 약간의 미래 시각은 지금으로 본다. */
const FUTURE_TOLERANCE_MS = 60_000;
const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/** 브라우저에 그 언어의 날짜 자료가 없으면(Chromium 의 몽골어) Intl 이 브라우저 기본 언어로 떨어지므로 영어 형식으로 고정한다. */
const dateFormatLocale = (locale: AppLocale) => (Intl.DateTimeFormat.supportedLocalesOf([locale]).length ? locale : "en");

export const exactTimeLabel = (value: string | Date, locale: AppLocale, timeZone = "Asia/Seoul") => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(dateFormatLocale(locale), {calendar: "gregory", dateStyle: "medium", timeStyle: "short", timeZone}).format(date);
};

/** 상대 표기를 쓸 수 없으면(7일 이상, 먼 미래, 잘못된 값) null을 돌려 호출부가 절대 날짜를 쓰게 한다. */
export function formatRelativeTime(value: string | Date, locale: AppLocale, now: number = Date.now()): string | null {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time) || !Number.isFinite(now)) return null;
  const elapsed = now - time;
  if (elapsed < -FUTURE_TOLERANCE_MS || elapsed >= RELATIVE_TIME_MAX_DAYS * DAY) return null;
  if (elapsed < MINUTE) return justNowLabel(locale);
  const rtf = new Intl.RelativeTimeFormat(locale, {numeric: "always", style: "long"});
  if (elapsed < HOUR) return rtf.format(-Math.floor(elapsed / MINUTE), "minute");
  if (elapsed < DAY) return rtf.format(-Math.floor(elapsed / HOUR), "hour");
  return rtf.format(-Math.floor(elapsed / DAY), "day");
}

/** 일본어는 narrow 단위가 "3m"이라 short("3 分")를 쓴다. 몽골어(beta)는 브라우저에 단위 자료가 없어 영어 "3h"를 따른다. */
const compactUnitDisplay = (locale: AppLocale) => (locale === "ja" ? "short" : "narrow");

/**
 * 댓글·답글 이름 줄의 짧은 시각. 7일 안은 "3분"·"2시간"·"3일", 그 뒤는 숫자 날짜만 쓴다(compactDateLabel).
 * 전체 시각은 호출부(CommentTime)가 title 로 남긴다.
 */
export function compactTimeLabel(value: string | Date, locale: AppLocale, now: number = Date.now(), timeZone = "Asia/Seoul"): string {
  const date = new Date(value);
  const time = date.getTime();
  if (!Number.isFinite(time) || !Number.isFinite(now)) return "";
  const elapsed = now - time;
  if (elapsed >= -FUTURE_TOLERANCE_MS && elapsed < RELATIVE_TIME_MAX_DAYS * DAY) {
    if (elapsed < MINUTE) return justNowLabel(locale);
    const [amount, unit] = elapsed < HOUR ? [Math.floor(elapsed / MINUTE), "minute"] : elapsed < DAY ? [Math.floor(elapsed / HOUR), "hour"] : [Math.floor(elapsed / DAY), "day"];
    return new Intl.NumberFormat(locale === "mn" ? "en" : locale, {style: "unit", unit, unitDisplay: compactUnitDisplay(locale)}).format(amount as number);
  }
  return compactDateLabel(date, locale, now, timeZone);
}

/**
 * 숫자로만 쓴 짧은 날짜. 같은 해는 월·일("11/28", 러시아어 "28.11"), 다른 해는 두 자리 연도를 붙인다("25.11.28", 영어 "11/28/25", 러시아어 "28.11.25").
 * 순서와 구분 기호는 그 언어의 Intl 을 따르고, 월 이름 글자("Nov", "нояб.")는 좁은 답글 줄에 안 들어가 쓰지 않는다.
 * 지금 시각을 모르면(now 가 null, 서버 HTML) 틀린 해로 읽히지 않게 항상 연도를 붙인다.
 */
export function compactDateLabel(value: string | Date, locale: AppLocale, now: number | null = Date.now(), timeZone = "Asia/Seoul"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || (now !== null && !Number.isFinite(now))) return "";
  const year = (at: Date) => new Intl.DateTimeFormat("en", {calendar: "gregory", year: "numeric", timeZone}).format(at);
  const sameYear = now !== null && year(date) === year(new Date(now));
  if (locale === "ko") {
    // Intl 의 한국어 숫자 날짜는 "11. 28."처럼 점과 빈칸이 붙어 길다.
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en", {calendar: "gregory", year: "2-digit", month: "2-digit", day: "2-digit", timeZone}).formatToParts(date).map(part => [part.type, part.value]));
    return sameYear ? `${Number(parts.month)}/${Number(parts.day)}` : `${parts.year}.${parts.month}.${parts.day}`;
  }
  // 몽골어(beta)는 위 justNow 처럼 영어를 따른다.
  return new Intl.DateTimeFormat(locale === "mn" ? "en" : locale, {calendar: "gregory", ...(sameYear ? {} : {year: "2-digit"}), month: "numeric", day: "numeric", timeZone}).format(date);
}
