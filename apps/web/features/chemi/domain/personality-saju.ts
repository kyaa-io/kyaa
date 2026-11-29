import { sajuAxisScoresFromChart, type SajuChartLike } from "./personality-saju-score";
import { sajuBaseline } from "./personality-saju-baseline";

export type { SajuChartLike };

const axisLetters = [["E", "I"], ["S", "N"], ["T", "F"], ["J", "P"]] as const;
export type SajuTilt = "even" | "some" | "clear";

export type SajuPersonality = {
  type: string;
  tilts: SajuTilt[];
  /** 기울기가 가장 약한 글자 하나씩을 뒤집은 가까운 유형 두 개. */
  near: string[];
  timeKnown: boolean;
  rule: string;
};

/** 기준 인구(1980~2012년생 무작위 생일 4,000명) 안에서 점수가 낮은 쪽에서 몇 % 지점인지. */
function percentile(axis: number, score: number) {
  const table = sajuBaseline.quantiles[axis];
  if (score <= table[0]) return 0;
  if (score >= table[table.length - 1]) return 100;
  const upper = table.findIndex((value) => value >= score);
  const lower = upper - 1;
  const span = table[upper] - table[lower];
  const step = 100 / (table.length - 1);
  return (lower + (span === 0 ? 0 : (score - table[lower]) / span)) * step;
}

function tiltOf(p: number): SajuTilt {
  const strength = Math.max(p, 100 - p);
  return strength >= 75 ? "clear" : strength >= 60 ? "some" : "even";
}

/**
 * 사주표에서 뽑은 놀이용 4글자. 같은 사주 → 같은 결과. 맞히는 규칙이 아니라 16유형이 고르게 나오도록 기준선을 맞춘 규칙이다.
 * 점수가 기준선(중앙값) 이상이면 앞 글자(E·S·T·J).
 */
export function sajuPersonality(chart: SajuChartLike): SajuPersonality {
  const scores = sajuAxisScoresFromChart(chart);
  const first = scores.map((score, axis) => score >= sajuBaseline.quantiles[axis][10]);
  const letters = first.map((isFirst, axis) => axisLetters[axis][isFirst ? 0 : 1]);
  const percentiles = scores.map((score, axis) => percentile(axis, score));
  const tilts = percentiles.map(tiltOf);
  const weakest = percentiles
    .map((p, axis) => [Math.abs(p - 50), axis] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, 2)
    .map(([, axis]) => axis);
  const near = weakest.map((axis) => letters.map((letter, i) => (i === axis ? axisLetters[i][letter === axisLetters[i][0] ? 1 : 0] : letter)).join(""));
  return { type: letters.join(""), tilts, near, timeKnown: chart.timeKnown, rule: sajuBaseline.rule };
}

/** 내 4글자와 사주 4글자에서 자리까지 같은 글자 수. */
export function sameLetterCount(mine: string, saju: string) {
  return [...mine].filter((letter, index) => letter === saju[index]).length;
}
