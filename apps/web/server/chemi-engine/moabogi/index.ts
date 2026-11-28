import { fortuneGrade, type computeDailyFortune } from "../fortune";
import type { scoreDay } from "../star/score";
import type { TarotCard } from "../tarot";
import ratings from "./tarot-ratings.json";

type Fortune = Extract<ReturnType<typeof computeDailyFortune>, { locked: false }>;
type Star = ReturnType<typeof scoreDay>;

export function dailyOverview(fortune: Fortune, star: Star, tarot: TarotCard) {
  const row = ratings[tarot.card];
  if (!row || row.id !== tarot.card) throw new RangeError("Unknown tarot card");
  const rating = tarot.reversed ? row.reversed : row.upright;
  const tarotScore = rating === "good" ? 100 : rating === "neutral" ? 50 : 0;
  const normalizeFortune = (value: number) => (value - 50) * 100 / 48;
  const normalizeStars = (value: number) => (value - 1) * 25;
  const score = Math.round(normalizeFortune(fortune.score) * 0.45
    + normalizeStars(star.stars.overall) * 0.35 + tarotScore * 0.2);
  const signals = [fortune.score >= 80, star.stars.overall >= 4, rating === "good"];
  const field = (key: "love" | "money" | "work" | "people") =>
    Math.round((normalizeFortune(fortune.fields[key]) + normalizeStars(star.stars[key])) / 2);
  return {
    score, grade: fortuneGrade(Math.round(50 + score * 0.48)), signals,
    agreement: signals.filter(Boolean).length,
    fields: { love: field("love"), money: field("money"), work: field("work"), people: field("people") },
    fortune, star, tarot: { ...tarot, rating },
  };
}
