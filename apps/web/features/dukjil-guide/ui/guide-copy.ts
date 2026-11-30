import { proofStageReward } from "@/features/passport-proofs/ui/proof-stage-copy";
import { messages } from "@/i18n/catalogs/features__dukjil-guide__ui__guide-copy";
import { messages as detailMessages } from "@/i18n/catalogs/features__dukjil-guide__ui__guide-detail";
import { translate } from "@/i18n/messages";
import type { AppLocale } from "@/i18n/locales";
import type { GuideActivity, GuideActivityKey } from "../domain/guide-model";
import { dukjilGuideSource } from "./guide-source";
import { dukjilGuideDetailSource } from "./guide-detail-source";
import { formatMileage } from "@/i18n/format-mileage";
import { mileageDisplayEnabled } from "@/i18n/mileage-env";
import { guideMileageTemplate, guideMileageWording, type GuideMileageKey } from "./guide-mileage-copy";

/** 개발 환경의 마일리지 표기. 문장이 따로 있는 키는 그 문장을, 나머지는 번역문의 `{n}P` 금액만 마일리지로 바꾼다. 가이드는 서버에서만 그려서 환경 값을 여기서 읽는다. */
function mileageText(locale: AppLocale, key: string, build: (values: readonly unknown[]) => string, values: readonly unknown[]) {
  const tokens = values.map((_, index) => `{${index}}`);
  const template = key in guideMileageWording ? guideMileageTemplate(locale, key as GuideMileageKey) : build(tokens);
  return template.replace(/\{(\d+)\}(P?)/g, (token, index: string, unit: string) => {
    const value = values[Number(index)];
    if (value === undefined) return token;
    return unit ? formatMileage(Number(value), locale) : String(value);
  });
}

export type GuideCopyKey = keyof typeof dukjilGuideSource;

/** ko/en come from guide-source.ts, the other locales from the i18n catalog; numbers are always passed in by the caller. */
export function guideText(locale: AppLocale, key: GuideCopyKey, values: readonly unknown[] = []) {
  const source = dukjilGuideSource[key];
  const english = locale === "ko" ? source.ko : source.en;
  if (mileageDisplayEnabled()) return mileageText(locale, key, (tokens) => translate(locale, messages[key], english, tokens), values);
  return translate(locale, messages[key], english, values);
}

export type GuideDetailKey = keyof typeof dukjilGuideDetailSource;

/** Copy added for the 2026-11-07 guide detail layout (hero lead, key figures, exchange, closing). */
export function guideDetailText(locale: AppLocale, key: GuideDetailKey, values: readonly unknown[] = []) {
  const source = dukjilGuideDetailSource[key];
  const english = locale === "ko" ? source.ko : source.en;
  if (mileageDisplayEnabled()) return mileageText(locale, key, (tokens) => translate(locale, detailMessages[key], english, tokens), values);
  return translate(locale, detailMessages[key], english, values);
}

const ACTIVITY_LABEL: Record<GuideActivityKey, GuideCopyKey> = {
  checkin: "dkgActCheckin", post: "dkgActPost", comment: "dkgActComment", reaction: "dkgActReaction", share: "dkgActShare",
  invite: "dkgActInvite", quiz: "dkgActQuiz", subscription: "dkgActSubscription", live_reserve: "dkgActLiveReserve",
  live_attend: "dkgActLiveAttend", survey: "dkgActSurvey", mission: "dkgActMission", event_checkin: "dkgActEventCheckin",
  event_review: "dkgActEventReview", proof: "dkgActProof",
};

export function activityLabel(locale: AppLocale, key: GuideActivityKey) {
  return guideText(locale, ACTIVITY_LABEL[key]);
}

export function pointsText(locale: AppLocale, a: GuideActivity) {
  if (a.points === null) return a.firstPoints === null ? "" : guideText(locale, "dkgPointsFirst", [a.firstPoints]);
  if (a.pointsMax !== null) return guideText(locale, "dkgPointsRange", [a.points, a.pointsMax]);
  return guideText(locale, "dkgPointsOne", [a.points]);
}

export function limitText(locale: AppLocale, a: GuideActivity) {
  const stage = a.key === "proof" && a.points === 1000 ? proofStageReward[locale] : "";
  if (!a.limit) return stage;
  const key = a.limit.per === "day" ? "dkgLimitDay" : a.limit.per === "month" ? "dkgLimitMonth" : "dkgLimitCreatorMonth";
  return [guideText(locale, key, [a.limit.max]), stage].filter(Boolean).join(" ");
}
