import "server-only";
import { balanceElements, dayStem, flowRelations, monthSpanAt, tenGod, yearTable, type Chart, type Pillar } from "@/app/chemi/saju/chart";
import { computeDailyFortune, fortuneGrade } from "../fortune";
import { calculateChart } from "../star/chart";

const fields = ["love", "money", "work", "rest", "people", "fandom"] as const;
type Field = typeof fields[number];
// 기존 운세의 행동 제안 키를 저장해 구매자가 선택한 언어로 풀이한다.
const monthlyCopy = {
  love: ["depthLoveA", "depthLoveB"],
  money: ["depthMoneyA", "depthMoneyB"],
  work: ["depthWorkA", "depthWorkB"],
  rest: ["depthRestA", "depthRestB"],
  people: ["depthPeopleA", "depthPeopleB"],
  fandom: ["depthFandomA", "depthFandomB"],
} as const;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** 내 일지(태어난 날 아래 글자)와 맺는 합·충·형. 한 해 근거와 달별 근거가 같은 식을 쓴다. */
const relationsWithDay = (chart: Chart, flow: Pillar) => [...new Set(flowRelations(chart, flow)
  .filter(relation => relation.natal.includes("day") && !relation.kind.startsWith("천간"))
  .map(relation => relation.kind))];

export function newYearReading(chart: Chart, natal: ReturnType<typeof calculateChart>, gender?: "male" | "female") {
  const day = chart.pillars.day;
  if (!day || !chart.pillars.year || !chart.pillars.month) return { locked: true } as const;
  const balance = balanceElements(chart);
  if (!balance) return { locked: true } as const;
  const annual = yearTable(chart, 2027, 1)[0]!;
  const dayRelations = relationsWithDay(chart, annual.pillar);
  const months = [];
  const yearlyFields = Object.fromEntries(fields.map(field => [field, 0])) as Record<Field, number>;
  let luck;
  for (let month = 1; month <= 12; month++) {
    const scored: { date: string; score: number }[] = [];
    const totals = { love: 0, money: 0, work: 0, rest: 0, people: 0, fandom: 0 };
    const days = new Date(Date.UTC(2027, month, 0)).getUTCDate();
    for (let date = 1; date <= days; date++) {
      const iso = new Date(Date.UTC(2027, month - 1, date)).toISOString().slice(0, 10);
      const reading = computeDailyFortune({ pillars: { ...chart.pillars, day }, gender }, iso);
      if (reading.locked) return { locked: true } as const;
      scored.push({ date: iso, score: reading.score });
      luck = { color: reading.luck.color, number: reading.luck.number, direction: reading.luck.direction };
      for (const field of fields) {
        totals[field] += reading.fields[field];
        yearlyFields[field] += reading.fields[field];
      }
    }
    const ranked = [...fields].sort((a, b) => totals[b] - totals[a]);
    // 점수가 같으면 먼저 오는 날을 고른다.
    const byScore = [...scored].sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
    const gentleDay = [...scored].sort((a, b) => a.score - b.score || a.date.localeCompare(b.date))[0]!.date;
    months.push({ month, average: mean(scored.map(day => day.score)), strongest: ranked[0]!, gentle: ranked[5]!,
      fields: Object.fromEntries(fields.map(field => [field, Math.round(totals[field] / days)])) as Record<Field, number>,
      bestDay: byScore[0]!.date, gentleDay });
  }
  for (const field of fields) yearlyFields[field] = Math.round(yearlyFields[field] / 365);
  const anchor = natal.ascendant ?? natal.planets.find(p => p.body === "Sun")!.longitude;
  const houses = [4, 5].map(sign => (sign - Math.floor(anchor / 30) + 12) % 12 + 1);
  const elementScore = mean(["fire", "earth"].map(e => e === balance.useful ? 98 : e === balance.supportive ? 86 : e === balance.adverse ? 52 : 74));
  const houseScore = mean(houses.map(h => [1, 5, 9].includes(h) ? 94 : [4, 7, 10].includes(h) ? 84 : 72));
  const score = Math.round(0.4 * elementScore + 0.4 * mean(months.map(m => m.average)) + 0.2 * houseScore);
  const ranked = [...months].sort((a, b) => b.average - a.average);
  return { locked: false, summary: { annual, dayRelations, score, grade: fortuneGrade(score), houses, luck, fields: yearlyFields,
    flow: months.map(m => Math.round(m.average)), best: ranked.slice(0, 2).map(m => m.month), gentle: ranked[11]!.month },
    details: months.map(({ average, ...rest }) => {
      // 달의 간지는 그 달 15일이 든 절기 달이다. 1월은 입춘 전이라 병오년의 달이 된다.
      const pillar = monthSpanAt(Date.UTC(2027, rest.month - 1, 15, 3)).pillar;
      return { ...rest, score: Math.round(average), pillar, stemGod: tenGod(dayStem(chart), pillar.heavenlyStem),
        dayRelations: relationsWithDay(chart, pillar),
        suggestions: [monthlyCopy[rest.strongest][0], monthlyCopy[rest.gentle][1]] as const };
    }) } as const;
}
