"use client";

import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSheet } from "@/components/fan-ui/fan-dialog";
import { FanText } from "@/components/fan-ui/fan-text";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import type { AppLocale } from "@/i18n/locales";
import {
  branchElement, branchHanja, branches, elementCounts, elementName, elements,
  isChart, pillarKeys, stemElement, stemHanja, stems, strengthOf,
} from "../saju/chart";
import { sajuTerms } from "../saju/terms-i18n";
import type { FortuneReading } from "./reading";
import pillarGuidance from "./manse-pillar-copy.json";
import intro from "./manse-intro.json";
import { fortuneBasis } from "./depth";
import { gradeKey } from "./deep/copy";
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
  const terms = locale === "ko" ? null : sajuTerms(locale);
  const [title, greeting] = intro[locale];
  const basis = result.locked ? [] : fortuneBasis(result.evidence);
  const daily = result.locked ? result.dayPillar : result.evidence.dayPillar;
  const todayStem = stems.find((stem) => stem === daily[0]);
  const todayBranch = branches.find((branch) => branch === daily[1]);
  const today = todayStem && todayBranch ? { heavenlyStem: todayStem, earthlyBranch: todayBranch } : null;
  const pillars = [today, ...pillarKeys.map((key) => chart.pillars[key])];
  const labels = ko ? ["오늘", "시", "일", "월", "년"] : [copy("today"), ...pillarKeys.map(sajuTerms(locale).pillar)];
  const counts = elementCounts(chart);
  const strength = strengthOf(chart);
  const countTotal = Object.values(counts).reduce((total, count) => total + count, 0);
  const elementLabel = (key: (typeof elements)[number]) => terms?.element(key) ?? elementName[key];
  const inspect = (item: Explanation) => {
    select(item);
    setSeen((previous) => new Set(previous).add(item.title));
  };
  const controls: Explanation[] = result.locked ? [] : [
    {
      title: ko ? "일지와 오늘 · 합과 충" : "Natal branch and today",
      meaning: ko ? "내 일지와 오늘 일진의 지지가 맺는 관계야." : "This compares your natal day branch with today’s branch.",
      evidence: `${chart.pillars.day?.earthlyBranch} · ${todayBranch} · ${result.evidence.relation}`,
      use: ko ? `${basis[1]?.plain ?? "오늘의 흐름을 살피는 단서로 봐요"}.` : "Use it as one clue to the day’s flow.",
    },
    {
      title: ko ? "오늘의 12운성" : "Today’s life stage",
      meaning: ko ? "일간과 오늘 지지 사이 기운의 단계를 나타내." : "This describes the stage of energy between your day stem and today’s branch.",
      evidence: terms?.stage(result.evidence.stage) ?? result.evidence.stage,
      use: ko ? "오늘 내 기운의 흐름을 살피는 데 써 봐." : "Use it to reflect on your energy today.",
    },
    {
      title: ko ? "도움 기운 · 행운색" : "Helpful element and lucky color",
      meaning: ko ? "도움 기운은 원국의 균형을 돕는 오행이야." : "The helpful element supports balance in your natal chart.",
      evidence: `${result.evidence.useful} · ${result.luck.color}`,
      use: ko ? "그 기운에 해당하는 색을 오늘의 포인트로 써 봐." : "Try the associated color as an accent today.",
    },
  ];
  if (!result.locked && result.luck.luckyHour) {
    const { start, end } = result.luck.luckyHour;
    controls.push({
      title: ko ? "행운 시간" : "Lucky hours",
      meaning: ko ? "내 일지와 육합을 이루는 지지의 시간이야." : "This period corresponds to the branch that forms a six-harmony pair with your natal day branch.",
      evidence: `${chart.pillars.day?.earthlyBranch} · ${start}:00–${end}:00 (KST)`,
      use: ko ? "하루 리듬을 돌아볼 때 참고해 봐." : "Use it as a reference when reflecting on the day’s rhythm.",
    });
  }

  return (
    <section className={styles.section} aria-labelledby="fortune-manse-title">
      <FanHeading as="h1" id="fortune-manse-title">{title}</FanHeading>
      <FanText as="p" role="body">{name} · {greeting}</FanText>
      <table className={styles.chart}>
        <thead><tr>
          <td />
          {labels.map((label) => <th key={label} scope="col"><FanText role="label">{label}</FanText></th>)}
        </tr></thead>
        <tbody>{(["stem", "branch"] as const).map((row) => (
          <tr key={row}>
            <th scope="row"><FanText role="label">{row === "stem" ? (ko ? "천간" : terms?.row[1]) : (ko ? "지지" : terms?.row[2])}</FanText></th>
            {pillars.map((pillar, index) => {
              if (!pillar) return <td key={index}><small>{ko ? "시간을 알면 열려요" : copy("birthTime")}</small></td>;
              const stem = row === "stem";
              const sign = stem ? pillar.heavenlyStem : pillar.earthlyBranch;
              const hanja = stem ? stemHanja[pillar.heavenlyStem] : branchHanja[pillar.earthlyBranch];
              const element = stem ? stemElement[pillar.heavenlyStem] : branchElement[pillar.earthlyBranch];
              const self = index === 2 && stem;
              const item = {
                title: `${sign} (${hanja}) · ${self ? (ko ? "일간" : terms?.stemSeat("day")) : labels[index] + " " + (stem ? (ko ? "천간" : "stem") : (ko ? "지지" : "branch"))}`,
                meaning: self
                  ? (ko ? "일간은 사주에서 나를 뜻하는 글자야." : "The day stem represents you in this chart.")
                  : (ko ? "이 글자는 기둥을 이루는 두 글자 중 하나야." : "This sign is one of the two parts of its pillar."),
                evidence: `${sign} · ${elementLabel(element)}${index === 0 && stem && !result.locked ? ` · ${basis[0]?.value ?? result.evidence.tenGod}` : ""}`,
                use: pillarGuidance[locale][character],
              };
              return (
                <td key={index} data-today={index === 0 || undefined} data-element={element} data-seen={seen.has(item.title) || undefined}>
                  <FanAction variant="text" ariaLabel={item.title} onClick={() => inspect(item)}>
                    <FanText as="strong" role="chart-symbol" lang="ko">{sign}</FanText><FanText role="meta">{hanja}</FanText>
                    {self && <small>{ko ? "나" : terms?.me}</small>}
                  </FanAction>
                </td>
              );
            })}
          </tr>
        ))}</tbody>
      </table>
      <div className={styles.metrics}>
        {elements.map((element) => (
          <FanAction variant="text" key={element} onClick={() => inspect({
            title: elementLabel(element),
            meaning: ko ? "오행은 원국에 어떤 기운이 있는지 나눠 보는 기준이야." : "The five elements describe different kinds of energy in your chart.",
            evidence: `${elementLabel(element)} · ${counts[element]}`,
            use: ko ? "다른 오행과 함께 보고 내 원국의 균형을 살펴봐." : "Compare it with the other elements to explore the chart’s balance.",
          })}>
            <span className={styles.metric}><span>{elementLabel(element)}</span><meter aria-label={elementLabel(element)} min={0} max={countTotal} value={counts[element]} /><span>{counts[element]}</span></span>
          </FanAction>
        ))}
        {strength && <FanAction variant="text" onClick={() => inspect({
          title: ko ? "신강·신약" : "Day-stem strength",
          meaning: ko ? "일간을 돕는 기운의 비중을 나타내." : "This measures the share of energy supporting the day stem.",
          evidence: `${terms?.strength(strength.class) ?? strength.class} · ${strength.index}`,
          use: ko ? "어떤 기운이 균형에 도움이 되는지 살펴봐." : "Use it to explore which elements support balance.",
        })}>
          <span className={styles.metric}><span>{ko ? "신강·신약" : "Strength"}</span><meter aria-label={ko ? "신강·신약" : "Strength"} min={0} max={100} value={strength.index} /><span>{strength.index}</span></span>
        </FanAction>}
      </div>
      {!result.locked && <FanText as="p" role="item">{copy("scoreGrade", { score: result.score, grade: ko ? result.grade.name : copy(gradeKey(result.score)) })}</FanText>}
      <div className={styles.controls}>
        {controls.map((item) => <FanAction variant="text" key={item.title} onClick={() => inspect(item)}>{item.title}</FanAction>)}
      </div>
      <FanSheet open={selected !== null} onOpenChange={(open) => { if (!open) select(null); }} title={selected?.title} closeLabel={copy("close")}>
        {selected && <>
          <FanText as="p" role="label">{name}</FanText>
          <FanText as="p" role="body">{selected.meaning} {ko ? `이 칸의 값은 ${selected.evidence}이야.` : `This cell shows ${selected.evidence}.`} {selected.use}</FanText>
          <details><summary>{ko ? "풀이 근거" : copy("basis")}</summary><FanText as="p" role="meta">{selected.evidence}</FanText></details>
        </>}
      </FanSheet>
    </section>
  );
}
