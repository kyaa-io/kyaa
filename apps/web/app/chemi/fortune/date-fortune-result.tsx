import { FanDisclosure } from "@/components/fan-ui/fan-collapsible";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanValueBar } from "@/components/fan-ui/fan-value-bar";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import { calendarLabel } from "@/features/chemi/i18n/calendar-label";
import { ReadingBasisRows } from "@/features/chemi/ui/result/reading-depth";
import type { AppLocale } from "@/i18n/locales";
import { tenGods, toHanja } from "../saju/chart";
import { tenGodPlain } from "../saju/terms";
import { sajuTerms } from "../saju/terms-i18n";
import { fortuneBasis, fortuneFlow } from "./depth";
import { flowKey, gradeKey, luckValue } from "./deep/copy";
import { fortuneAvoidTip, fortuneFieldTip, localizedAvoidTip, localizedFieldTip } from "./more";
import { selectedDayWording } from "./date-wording";
import { localizedDayPillar } from "./result-copy";
import { englishFortuneBasis } from "./result.en";
import { fortuneCharacters, type FortuneCharacterId } from "./lines";
import type { FortuneReading } from "./reading";
import styles from "./result.module.css";

const areas = [["work", "work"], ["money", "money"], ["love", "love"], ["rest", "health"], ["people", "people"]] as const;

export function DateFortuneResult({ result, date, character, locale }: {
  result: Extract<FortuneReading["result"], { locked: false }>;
  date: string;
  character: string;
  locale: AppLocale;
}) {
  const t = useReadingCopy();
  const say = (key: string) => t(key as Parameters<typeof t>[0]);
  const voice = fortuneCharacters.some(({ id }) => id === character) ? character as FortuneCharacterId : "plain";
  const { evidence, fields, luck } = result;
  const pillar = localizedDayPillar(locale, evidence.dayPillar);
  const hanja = toHanja(evidence.dayPillar, "pillar");
  const terms = locale === "ko" ? null : sajuTerms(locale);
  const god = tenGods.find(value => value === evidence.tenGod);
  const relation = god && terms ? terms.god(god) : evidence.tenGod;
  const best = areas.reduce((a, b) => fields[b[0]] > fields[a[0]] ? b : a);
  const lowest = areas.reduce((a, b) => fields[b[0]] < fields[a[0]] ? b : a);
  const advice = locale === "ko"
    ? selectedDayWording(fortuneFieldTip(best[0], fields[best[0]], voice))
    : localizedFieldTip(best[0], fields[best[0]], say);
  const avoid = locale === "ko" ? fortuneAvoidTip(lowest[0], voice) : localizedAvoidTip(lowest[0], say);
  const rows = locale === "ko" ? fortuneBasis(evidence).map(row => ({ ...row, plain: selectedDayWording(row.plain) })) : locale === "en" ? englishFortuneBasis(evidence) : [
    { term: t("tableTengod"), value: relation, plain: "" },
    { term: t("tableStage"), value: terms!.stage(evidence.stage), plain: "" },
    { term: t("tableYearpillar"), value: localizedDayPillar(locale, evidence.yearPillar), plain: "" },
  ];

  return (
    <div aria-live="polite" className={styles.dateResult}>
      <FanHeading as="h3">
        {t("dateGrade", {
          date: calendarLabel(locale, date, { calendar: "gregory", year: "numeric", month: "long", day: "numeric" }),
          grade: locale === "ko" ? result.grade.name : t(gradeKey(result.score)),
        })}
      </FanHeading>
      <FanText as="p" role="item">{t("fortuneScore", { score: result.score })}</FanText>
      <FanText as="p" role="body">
        {locale === "ko" ? selectedDayWording(fortuneFlow(result.grade.name, { ...evidence, voice: voice === "plain" ? undefined : voice })) : t(flowKey(result.score))}
      </FanText>
      <dl className={styles.facts}>
        <div>
          <FanText as="dt" role="meta">{t("tableDaypillar")}</FanText>
          <dd>
            <FanText as="strong" role="item">{pillar}</FanText>
            {hanja && hanja !== pillar && <> <FanText as="span" role="meta">{hanja}</FanText></>}
          </dd>
        </div>
        <div>
          <FanText as="dt" role="meta">{t("tableTengod")}</FanText>
          <FanText as="dd" role="body">{relation}{locale === "ko" && god && <> · {tenGodPlain[god]}</>}</FanText>
        </div>
      </dl>

      <FanHeading as="h3">{t("areas")}</FanHeading>
      {areas.map(([field, label]) => (
        <div className={styles.barRow} key={field}>
          <FanText role="meta">{t(label)}</FanText>
          <FanNumber locale={locale} value={fields[field]} />
          <FanValueBar label={t(label)} value={fields[field]} highlighted={field === best[0] && fields[best[0]] !== fields[lowest[0]]} />
        </div>
      ))}
      <dl className={styles.facts}>
        {([[ "tableLuckyhour", luck.luckyHour ], [ "tableResthour", luck.restHour ]] as const).map(([key, hour]) =>
          hour && <div key={key}>
            <FanText as="dt" role="meta">{t(key)}</FanText>
            <FanText as="dd" role="body">{t("hourRange", hour)} (KST)</FanText>
          </div>
        )}
        <div>
          <FanText as="dt" role="meta">{t("do")}</FanText>
          <FanText as="dd" role="body">{advice}</FanText>
        </div>
        {fields[best[0]] !== fields[lowest[0]] && <div>
          <FanText as="dt" role="meta">{t("avoid")} · {t(lowest[1])}</FanText>
          <FanText as="dd" role="body">{avoid}</FanText>
        </div>}
      </dl>
      <FanText as="p" role="body">{t("luckyPair", { color: luckValue(luck.color, locale), number: luck.number })}</FanText>
      <FanDisclosure label={t("whyScore")}><ReadingBasisRows rows={rows} /></FanDisclosure>
    </div>
  );
}
