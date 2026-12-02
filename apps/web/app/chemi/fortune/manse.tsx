"use client";

import { FanValueBar } from "@/components/fan-ui/fan-value-bar";
import { Fragment, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSheet } from "@/components/fan-ui/fan-dialog";
import { FanText } from "@/components/fan-ui/fan-text";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import type { AppLocale } from "@/i18n/locales";
import {
  branchElement, branchHanja, branches, elementCounts, elementName, elements,
  hiddenStemDays, mainStem, tenGod, isChart, pillarKeys, stemElement, stemHanja, stems, strengthOf,
} from "../saju/chart";
import { relationKinds, sajuTerms, type RelationWord } from "../saju/terms-i18n";
import type { FortuneReading } from "./reading";
import pillarGuidance from "./manse-pillar-copy.json";
import detailsCopy from "./manse-detail-copy.json";
import koCopy from "./manse.ko.json";
import intro from "./manse-intro.json";
import { fortuneBasis } from "./depth";
import { luckValue } from "./deep/copy";
import styles from "./manse.module.css";

type Explanation = { title: string; meaning: string; evidence: string; use: string };

export function FortuneManse({ locale, result, name, character }: {
  locale: AppLocale;
  result: FortuneReading["result"];
  name: string;
  character: keyof typeof pillarGuidance.ko;
}) {
  const copy = useReadingCopy();
  const [selected, select] = useState<Explanation | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const chart = result.chart;
  if (!isChart(chart)) return null;

  const ko = locale === "ko";
  const localizedDetails = locale === "ko" || locale === "en" ? null : detailsCopy[locale];
  const terms = locale === "ko" ? null : sajuTerms(locale);
  const [title, defaultGreeting] = intro[locale];
  const greeting = ko ? {
    changha: defaultGreeting,
    elina: koCopy.greetingElina,
    yuna: koCopy.greetingYuna,
    dosa: koCopy.greetingDosa,
  }[character] : defaultGreeting;
  const dayStem = chart.pillars.day?.heavenlyStem;
  const godLabel = (other: (typeof stems)[number]) => {
    if (!dayStem) return "—";
    const god = tenGod(dayStem, other);
    return terms?.god(god) ?? god;
  };
  const basis = result.locked ? [] : fortuneBasis(result.evidence);
  const daily = result.locked ? result.dayPillar : result.evidence.dayPillar;
  const todayStem = stems.find((stem) => stem === daily[0]);
  const todayBranch = branches.find((branch) => branch === daily[1]);
  const today = todayStem && todayBranch ? { heavenlyStem: todayStem, earthlyBranch: todayBranch } : null;
  const pillars = [today, ...pillarKeys.map((key) => chart.pillars[key])];
  const labels = ko ? [koCopy.today, koCopy.hour, koCopy.day, koCopy.month, koCopy.year] : [copy("today"), ...pillarKeys.map(sajuTerms(locale).pillar)];
  const counts = elementCounts(chart);
  const strength = strengthOf(chart);
  const countTotal = Object.values(counts).reduce((total, count) => total + count, 0);
  const elementLabel = (key: (typeof elements)[number]) => terms?.element(key) ?? elementName[key];
  const inspect = (item: Explanation) => {
    select(item);
    setSeen((previous) => new Set(previous).add(item.title));
  };
  const dayBranch = chart.pillars.day?.earthlyBranch;
  const usefulElement = result.locked ? undefined : elements[koCopy.elementCodes.indexOf(result.evidence.useful)];
  const displayBranch = (branch: (typeof branches)[number] | undefined) =>
    branch ? (ko ? branch : branchHanja[branch]) : "—";
  const controls: Explanation[] = result.locked ? [] : [
    {
      title: ko ? koCopy.relationTitle : copy("relationTitle"),
      meaning: ko ? koCopy.relationMeaning : localizedDetails?.relation ?? "This compares your natal day branch with today’s branch.",
      evidence: `${displayBranch(dayBranch)} · ${displayBranch(todayBranch)} · ${terms && relationKinds.includes(result.evidence.relation as RelationWord) ? terms.relation(result.evidence.relation as RelationWord) : result.evidence.relation}`,
      use: ko ? `${basis[1]?.plain ?? koCopy.relationFallback}.` : locale === "en" ? "Use it as one clue to the day’s flow." : "",
    },
    {
      title: ko ? koCopy.stageTitle : copy("lifeStage"),
      meaning: ko ? koCopy.stageMeaning : localizedDetails?.stage ?? "This describes the stage of energy between your day stem and today’s branch.",
      evidence: terms?.stage(result.evidence.stage) ?? result.evidence.stage,
      use: ko ? koCopy.stageUse : locale === "en" ? "Use it to reflect on your energy today." : "",
    },
    {
      title: ko ? koCopy.luckTitle : copy("tableColor"),
      meaning: ko ? koCopy.luckMeaning : localizedDetails?.luck ?? "The helpful element supports balance in your natal chart.",
      evidence: `${usefulElement ? elementLabel(usefulElement) : result.evidence.useful} · ${luckValue(result.luck.color, locale)}`,
      use: ko ? koCopy.luckUse : locale === "en" ? "Try the associated color as an accent today." : "",
    },
  ];
  if (!result.locked && result.luck.luckyHour) {
    const { start, end } = result.luck.luckyHour;
    controls.push({
      title: ko ? koCopy.hoursTitle : copy("luckyTime"),
      meaning: ko ? koCopy.hoursMeaning : localizedDetails?.hours ?? "This period corresponds to the branch that forms a six-harmony pair with your natal day branch.",
      evidence: `${displayBranch(dayBranch)} · ${start}:00–${end}:00 (KST)`,
      use: ko ? koCopy.hoursUse : locale === "en" ? "Use it as a reference when reflecting on the day’s rhythm." : "",
    });
  }

  return (
    <section className={styles.section} aria-labelledby="fortune-manse-title">
      <FanHeading as="h1" id="fortune-manse-title">{title}</FanHeading>
      <FanText as="p" role="body">{name} · {greeting}</FanText>
      <table className={styles.chart} lang={locale}>
        <thead><tr>
          <td />
          {labels.map((label) => <th key={label} scope="col"><FanText role="label">{label}</FanText></th>)}
        </tr></thead>
        <tbody>{(["stem", "branch"] as const).map((row) => (
          <Fragment key={row}>
          <tr key={row}>
            <th scope="row"><FanText role="label">{row === "stem" ? (ko ? koCopy.stem : terms?.row[1]) : (ko ? koCopy.branch : terms?.row[2])}</FanText></th>
            {pillars.map((pillar, index) => {
              if (!pillar) return <td key={index}><small>{ko ? koCopy.hourLocked : copy("birthTime")}</small></td>;
              const stem = row === "stem";
              const sign = stem ? pillar.heavenlyStem : pillar.earthlyBranch;
              const hanja = stem ? stemHanja[pillar.heavenlyStem] : branchHanja[pillar.earthlyBranch];
              const element = stem ? stemElement[pillar.heavenlyStem] : branchElement[pillar.earthlyBranch];
              const self = index === 2 && stem;
              const rowLabel = stem ? (terms?.row[1] ?? koCopy.stem) : (terms?.row[2] ?? koCopy.branch);
              const seat = self ? (terms?.stemSeat("day") ?? koCopy.dayStem) : `${labels[index]} ${rowLabel}`;
              const evidence = `${hanja} · ${elementLabel(element)} · ${self ? (terms?.me ?? koCopy.me) : godLabel(stem ? pillar.heavenlyStem : mainStem(pillar.earthlyBranch))}`;
              const focus = self ? koCopy.dayStemFocus : koCopy.cellFocus.replace("{column}", labels[index]).replace("{row}", rowLabel);
              const focusCopula = (focus.charCodeAt(focus.length - 1) - 0xac00) % 28 === 0 ? koCopy.copulaWithoutFinal : koCopy.copulaWithFinal;
              const question = self ? koCopy.dayStemQuestion : (stem ? [
                koCopy.todayStemQuestion,
                koCopy.hourStemQuestion,
                koCopy.otherStemQuestion,
                koCopy.monthStemQuestion,
                koCopy.yearStemQuestion,
              ] : [
                koCopy.todayBranchQuestion,
                koCopy.hourBranchQuestion,
                koCopy.dayBranchQuestion,
                koCopy.monthBranchQuestion,
                koCopy.yearBranchQuestion,
              ])[index];
              const item = {
                title: `${ko ? sign + " (" + hanja + ")" : hanja} · ${seat}`,
                meaning: ko ? {
                  changha: koCopy.changhaCell.replace("{focus}", focus).replace("{question}", question),
                  elina: koCopy.elinaCell.replace("{focus}", focus).replace("{copula}", focusCopula).replace("{question}", question),
                  yuna: koCopy.yunaCell.replace("{focus}", focus).replace("{question}", question),
                  dosa: koCopy.dosaCell.replace("{focus}", focus).replace("{question}", question),
                }[character] : self ? (localizedDetails?.dayStem ?? "The day stem represents you in this chart.") : "",
                evidence,
                use: !ko && index === 0 ? pillarGuidance[locale][character] : "",
              };
              return (
                <td key={index} data-today={index === 0 || undefined} data-element={element} data-seen={seen.has(item.title) || undefined}>
                  <FanAction variant="text" ariaLabel={item.title} onClick={() => inspect(item)}>
                    <FanText as="strong" role="chart-symbol">{ko ? sign : hanja}</FanText><FanText role="meta" lang={ko ? undefined : "ko"}>{ko ? hanja : sign}</FanText>
                    <FanText role="meta" className={styles.self} aria-hidden={self ? undefined : true}>{self ? (terms?.me ?? koCopy.me) : "\u00a0"}</FanText>
                  </FanAction>
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row"><FanText role="meta">{locale === "en" ? "Ten gods" : terms?.row[0] ?? koCopy.tenGod}</FanText></th>
            {pillars.map((pillar, index) => <td key={index}><FanText role="meta">
              {!pillar ? "—" : godLabel(row === "stem" ? pillar.heavenlyStem : mainStem(pillar.earthlyBranch))}
            </FanText></td>)}
          </tr>
          </Fragment>
        ))}
          <tr>
            <th scope="row"><FanText role="meta">{terms?.row[3] ?? koCopy.hidden}</FanText></th>
            {pillars.map((pillar, index) => <td key={index}><FanText role="meta">
              {pillar ? hiddenStemDays[pillar.earthlyBranch].map(([stem]) => stemHanja[stem]).join(" ") : "—"}
            </FanText></td>)}
          </tr>
        </tbody>
      </table>
      <div className={styles.metrics}>
        {elements.map((element) => (
          <FanAction variant="text" key={element} onClick={() => inspect({
            title: elementLabel(element),
            meaning: ko ? koCopy.elementMeaning : localizedDetails?.element ?? "The five elements describe different kinds of energy in your chart.",
            evidence: `${elementLabel(element)} · ${counts[element]}`,
            use: ko ? koCopy.elementUse : locale === "en" ? "Compare it with the other elements to explore the chart’s balance." : "",
          })}>
            <span className={styles.metric} data-element={element}><span>{elementLabel(element)}</span><span>{counts[element]}</span><FanValueBar label={elementLabel(element)} max={countTotal} value={counts[element]} colors={{ fill: "var(--manse-ink)", track: "var(--manse-element)" }} /></span>
          </FanAction>
        ))}
        {strength && <FanAction variant="text" onClick={() => inspect({
          title: ko ? koCopy.strengthTitle : copy("strengthTitle"),
          meaning: ko ? koCopy.strengthMeaning : localizedDetails?.strength ?? "This measures the share of energy supporting the day stem.",
          evidence: `${terms?.strength(strength.class) ?? strength.class} · ${strength.index}`,
          use: ko ? koCopy.strengthUse : locale === "en" ? "Use it to explore which elements support balance." : "",
        })}>
          <span className={styles.metric}><span>{ko ? koCopy.strengthTitle : copy("strengthTitle")}</span><span>{strength.index}</span><FanValueBar label={ko ? koCopy.strengthTitle : copy("strengthTitle")} value={strength.index} /></span>
        </FanAction>}
      </div>
      <div className={styles.controls}>
        {controls.map((item) => <FanAction variant="text" key={item.title} onClick={() => inspect(item)}>{item.title}</FanAction>)}
      </div>
      <FanSheet open={selected !== null} onOpenChange={(open) => { if (!open) select(null); }} title={selected?.title} closeLabel={copy("close")}>
        {selected && <>
          <FanText as="p" role="label">{name}</FanText>
          <FanText as="p" role="body">{selected.evidence}</FanText>
          {(selected.meaning || selected.use) && <FanText as="p" role="body">{selected.meaning} {selected.use}</FanText>}
          <details className={styles.detail}><summary>{ko ? koCopy.basis : copy("basis")}</summary><FanText as="p" role="meta">{selected.evidence}</FanText></details>
        </>}
      </FanSheet>
    </section>
  );
}
