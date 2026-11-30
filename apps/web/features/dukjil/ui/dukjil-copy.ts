import { formatMileage } from "@/i18n/format-mileage";
import { messages } from "@/i18n/catalogs/features__dukjil__ui__dukjil-copy";
import { messages as missionMessages } from "@/i18n/catalogs/features__dukjil__ui__dukjil-mission-source";
import { translate } from "@/i18n/messages";
import type { AppLocale } from "@/i18n/locales";
import { dukjilMissionSource } from "./dukjil-mission-source";
import { dukjilSource } from "./dukjil-source";
import { dukjilStanSource } from "./dukjil-stan-source";
import { messages as stanMessages } from "@/i18n/catalogs/features__dukjil__ui__dukjil-stan-source";

const allSource = { ...dukjilSource, ...dukjilMissionSource, ...dukjilStanSource };
const allMessages = { ...messages, ...missionMessages, ...stanMessages };
export type DukjilCopyKey = keyof typeof allSource;

/** ko/en come from the source files, the other locales from the i18n catalogs; numbers are always passed in by the caller. */
export function dukjilText(locale: AppLocale, key: DukjilCopyKey, values: readonly unknown[] = []) {
  const source = allSource[key];
  return translate(locale, allMessages[key], locale === "ko" ? source.ko : source.en, values);
}

/** 마일리지판 문장(DOC-1pam0-MILEAGE-WORDING). 단위 글자 `{n}P`만 바꾸면 되는 문장은 따로 두지 않고, 낱말이 달라지는 문장만 둔다. mn은 영어. */
const mileageWording: Partial<Record<DukjilCopyKey, Readonly<Record<Exclude<AppLocale, "mn">, string>>>> = {
  dukjilCapReached: {
    ko: "오늘 받을 수 있는 마일리지를 모두 받았어요", en: "You've received all of today's miles", ja: "今日もらえるマイルをすべて受け取りました",
    "zh-Hans": "今天可获得的里程已全部领取", "zh-Hant": "今天可獲得的里程已全部領取", es: "Ya recibiste todas las millas de hoy",
    id: "Kamu sudah menerima semua mil hari ini", vi: "Bạn đã nhận hết số dặm của hôm nay", th: "คุณรับไมล์ของวันนี้ครบแล้ว",
    pt: "Você já recebeu todas as milhas de hoje", fr: "Vous avez reçu tous les miles du jour", ru: "Вы получили все мили на сегодня",
  },
};

/** `dukjilText`의 마일리지판. `{n}P` 금액은 공통 마일리지 표기로 바꾼다. 마일리지 표기를 켠 환경의 화면에서만 부른다. */
export function dukjilMileageText(locale: AppLocale, key: DukjilCopyKey, values: readonly unknown[] = []) {
  const own = mileageWording[key];
  const tokens = values.map((_, index) => `{${index}}`);
  const template = own ? own[locale === "mn" ? "en" : locale] : dukjilText(locale, key, tokens);
  return template.replace(/\{(\d+)\}(P?)/g, (token, index: string, unit: string) => {
    const value = values[Number(index)];
    if (value === undefined) return token;
    return unit ? formatMileage(Number(String(value).replace(/,/g, "")), locale) : String(value);
  });
}
