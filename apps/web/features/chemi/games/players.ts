import { parseAppLocale, type AppLocale } from "@/i18n/locales";

/** 게임을 끝낸(1점 이상) 사람 수: 오늘 · 이번 주 · 지금까지. chemi_game_players 가 주는 값 그대로다. */
export type GamePlayers = { today: number; week: number; total: number };
export type PlayersPeriod = "today" | "week" | "all";

/** 풀이의 chemi_participation 과 같은 규칙: 오늘 7명 이상이면 오늘, 아니면 이번 주 7명 이상, 아니면 지금까지, 0명이면 보이지 않는다(K-7ddb53). */
const MIN_PEOPLE = 7;

export function pickPlayers(players: GamePlayers | null | undefined): { period: PlayersPeriod; count: number } | null {
  if (!players) return null;
  if (players.today >= MIN_PEOPLE) return { period: "today", count: players.today };
  if (players.week >= MIN_PEOPLE) return { period: "week", count: players.week };
  if (players.total > 0) return { period: "all", count: players.total };
  return null;
}

export function readPlayers(value: unknown): GamePlayers | null {
  if (!value || typeof value !== "object") return null;
  const { today, week, total } = value as Record<string, unknown>;
  // 오늘 값이 없는 옛 응답(마이그레이션 전)은 오늘 0명으로 읽어 이번 주·지금까지로 넘어간다.
  return Number.isInteger(week) && Number.isInteger(total)
    ? { today: Number.isInteger(today) ? today as number : 0, week: week as number, total: total as number } : null;
}

const table: Record<AppLocale, readonly [string, string, string]> = {
  ko: ["오늘 {n}명 참여", "이번 주 {n}명 참여", "지금까지 {n}명 참여"],
  en: ["{n} played today", "{n} played this week", "{n} players so far"],
  ja: ["今日{n}人が参加", "今週{n}人が参加", "これまで{n}人が参加"],
  "zh-Hans": ["今日{n}人参与", "本周{n}人参与", "累计{n}人参与"],
  "zh-Hant": ["今日{n}人參與", "本週{n}人參與", "累計{n}人參與"],
  es: ["{n} participantes hoy", "{n} participantes esta semana", "{n} participantes en total"],
  id: ["{n} pemain hari ini", "{n} pemain minggu ini", "{n} pemain sejauh ini"],
  vi: ["{n} người tham gia hôm nay", "{n} người tham gia tuần này", "{n} người đã tham gia"],
  th: ["วันนี้มีผู้เล่น {n} คน", "สัปดาห์นี้มีผู้เล่น {n} คน", "ผู้เล่นทั้งหมด {n} คน"],
  pt: ["{n} participantes hoje", "{n} participantes nesta semana", "{n} participantes no total"],
  fr: ["{n} participants aujourd'hui", "{n} participants cette semaine", "{n} participants au total"],
  ru: ["Сегодня участников: {n}", "На этой неделе участников: {n}", "Всего участников: {n}"],
  mn: ["Өнөөдөр {n} хүн оролцсон", "Энэ долоо хоногт {n} хүн оролцсон", "Нийт {n} хүн оролцсон"],
};
const index: Record<PlayersPeriod, 0 | 1 | 2> = { today: 0, week: 1, all: 2 };

/** 게임 시작 화면과 입구 랭킹 카드가 함께 쓰는 한 줄. 보일 사람이 없으면 null. */
export function playersLine(locale: string, players: GamePlayers | null | undefined): string | null {
  const picked = pickPlayers(players);
  if (!picked) return null;
  const parsed = parseAppLocale(locale);
  return table[parsed][index[picked.period]].replace("{n}", new Intl.NumberFormat(parsed).format(picked.count));
}
