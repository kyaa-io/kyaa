import {
  branches, elementRatio, hiddenStemDays, tenGod, type Branch, type Chart, type Stem,
} from "@/app/chemi/saju/chart";
import { sajuBaseline } from "./personality-saju-baseline";

export type SajuChartLike = Pick<Chart, "pillars" | "timeKnown">;

const yangStems = new Set<string>(["갑", "병", "무", "경", "임"]);
const yangBranches = new Set<string>(["자", "인", "진", "오", "신", "술"]);

// 월지(태어난 달)의 계절값: 따뜻한 달은 +, 서늘한 달은 −. T/F 축의 재료다.
const seasonValue: Record<Branch, number> = {
  인: 1, 묘: 1, 사: 1, 오: 1, 진: 0.5, 미: 0.5, 술: -0.5, 축: -0.5, 신: -1, 유: -1, 해: -1, 자: -1,
};

type Weighted = { god: ReturnType<typeof tenGod>; weight: number };

/** 일간을 뺀 천간은 1, 지지는 지장간 일수를 30으로 나눈 몫으로 십신에 나눠 담는다. */
function weightedTenGods(chart: SajuChartLike): Weighted[] {
  const day = chart.pillars.day!.heavenlyStem;
  const rows: Weighted[] = [];
  for (const key of ["year", "month", "day", "hour"] as const) {
    const pillar = chart.pillars[key];
    if (!pillar) continue;
    if (key !== "day") rows.push({ god: tenGod(day, pillar.heavenlyStem), weight: 1 });
    for (const [stem, days] of hiddenStemDays[pillar.earthlyBranch] as readonly (readonly [Stem, number])[]) {
      rows.push({ god: tenGod(day, stem), weight: days / 30 });
    }
  }
  return rows;
}

const share = (rows: Weighted[], gods: readonly string[]) => {
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  return rows.filter((row) => gods.includes(row.god)).reduce((sum, row) => sum + row.weight, 0) / total;
};

/** E/I 축의 두 재료: 양 글자 비율(일간 보정 포함)과 나서는 기운(식상·비겁 − 인성). 기준선 계산에도 쓴다. */
export function sajuEnergyTerms(chart: SajuChartLike): [number, number] {
  const gods = weightedTenGods(chart);
  const letters = (["year", "month", "day", "hour"] as const).flatMap((key) => {
    const pillar = chart.pillars[key];
    return pillar ? [{ yang: yangStems.has(pillar.heavenlyStem) }, { yang: yangBranches.has(pillar.earthlyBranch) }] : [];
  });
  const yangShare = letters.filter((letter) => letter.yang).length / letters.length
    + (yangStems.has(chart.pillars.day!.heavenlyStem) ? 0.25 : -0.25);
  const assertive = share(gods, ["비견", "겁재", "식신", "상관"]) - share(gods, ["편인", "정인"]);
  return [yangShare, assertive];
}

/** 네 축 점수. 높을수록 앞 글자(E·S·T·J). 축마다 다른 사주 재료를 쓴다. */
export function sajuAxisScoresFromChart(chart: SajuChartLike): [number, number, number, number] {
  const gods = weightedTenGods(chart);
  const [yangShare, assertive] = sajuEnergyTerms(chart);
  const { ei } = sajuBaseline;
  const energy = (yangShare - ei.yangMean) / ei.yangSd + (assertive - ei.assertMean) / ei.assertSd;

  const ratio = elementRatio(chart);
  const grounded = ratio.earth + ratio.metal - ratio.water - ratio.wood;

  const month = chart.pillars.month?.earthlyBranch;
  const warmth = (ratio.fire - ratio.water) / 100 + (month && branches.includes(month) ? seasonValue[month] : 0);

  const orderly = share(gods, ["정관", "정재", "정인", "식신"]) - share(gods, ["편관", "편재", "편인", "상관"]);
  return [energy, grounded, -warmth, orderly];
}
