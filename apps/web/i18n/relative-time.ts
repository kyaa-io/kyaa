import type {AppLocale} from "./locales";
import {justNowLabel} from "./catalogs/common__relative-time";

/** 이 일수 이상 지난 시각은 상대 표기 대신 기존 절대 날짜 표기를 쓴다. */
export const RELATIVE_TIME_MAX_DAYS = 7;
/** 서버·브라우저 시계 차이로 생기는 약간의 미래 시각은 지금으로 본다. */
const FUTURE_TOLERANCE_MS = 60_000;
const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

export const exactTimeLabel = (value: string | Date, locale: AppLocale, timeZone = "Asia/Seoul") => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {calendar: "gregory", dateStyle: "medium", timeStyle: "short", timeZone}).format(date);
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
 * 댓글·답글 이름 줄의 짧은 시각. 7일 안은 "3분"·"2시간"·"3일", 그 뒤 같은 해는 "11/28"(영어 "Nov 28"),
 * 다른 해는 "2025.11.28"(영어 "Nov 28, 2025", 일본어 "2025/11/28"). 전체 시각은 호출부가 title 로 남긴다.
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

/** 짧은 날짜만: 같은 해 "11/28"(영어 "Nov 28"), 다른 해 "2025.11.28"(영어 "Nov 28, 2025"). 상대 시간을 쓰지 않는 공지 댓글도 이것을 쓴다. */
export function compactDateLabel(value: string | Date, locale: AppLocale, now: number = Date.now(), timeZone = "Asia/Seoul"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || !Number.isFinite(now)) return "";
  const year = (at: Date) => new Intl.DateTimeFormat("en", {calendar: "gregory", year: "numeric", timeZone}).format(at);
  const sameYear = year(date) === year(new Date(now));
  if (locale === "ko") {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en", {calendar: "gregory", year: "numeric", month: "2-digit", day: "2-digit", timeZone}).formatToParts(date).map(part => [part.type, part.value]));
    return sameYear ? `${Number(parts.month)}/${Number(parts.day)}` : `${parts.year}.${parts.month}.${parts.day}`;
  }
  // 영어(몽골어 beta 는 위 justNow 처럼 영어를 따른다)는 "Nov 28", 나머지는 그 언어 순서의 숫자 날짜("11/28"·"28/11/25")로 좁은 답글 줄에 맞춘다.
  // 다른 해의 연도는 신고 버튼 글자가 긴 언어(es·pt·id 등)에서도 390 들여쓴 답글 한 줄에 들도록 두 자리로 쓴다. 중국어·일본어는 연-월-일 순서라 두 자리면 헷갈려 네 자리를 둔다.
  const english = locale === "en" || locale === "mn";
  const fullYear = english || locale === "ja" || locale === "zh-Hans" || locale === "zh-Hant";
  return new Intl.DateTimeFormat(english ? "en" : locale, {calendar: "gregory", ...(sameYear ? {} : {year: fullYear ? "numeric" : "2-digit"}), month: english ? "short" : "numeric", day: "numeric", timeZone}).format(date);
}
