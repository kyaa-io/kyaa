import { STAMP_TIER_POLICY_VERSION, type FanTierPolicy } from "@/features/rewards/domain/fan-tier-policy";
import { fanTierName } from "@/features/rewards/domain/fan-stage";
import { parseAppLocale, type AppLocale } from "@/i18n/locales";

const labels: Record<AppLocale, string> = {
  ko: "하루 무료 {n}판",
  en: "{n} free plays per day",
  ja: "1日{n}回無料",
  "zh-Hans": "每天免费 {n} 次",
  "zh-Hant": "每天免費 {n} 次",
  es: "{n} partidas gratis al día",
  fr: "{n} parties gratuites par jour",
  id: "{n} permainan gratis per hari",
  mn: "Өдөрт {n} удаа үнэгүй",
  pt: "{n} partidas grátis por dia",
  ru: "Бесплатных игр в день: {n}",
  th: "เล่นฟรีวันละ {n} รอบ",
  vi: "{n} lượt chơi miễn phí mỗi ngày",
};

/** The free games a day of a fan who is not signed in (and of every fan before the stamp tier policy). The lobby answers the member's own number. */
export const BASE_FREE_GAMES = 3;

export function dailyGameLimit(locale: string, freeLimit: number = BASE_FREE_GAMES) {
  return labels[parseAppLocale(locale)].replace("{n}", String(freeLimit));
}

/** The tiers that play more than the base number: the sentence around the "Silver 4, Gold 5 …" list. */
const tierSentences: Record<AppLocale, string> = {
  ko: "팬 등급이 높으면 게임마다 하루 무료 판이 늘어요: {list}.",
  en: "Higher fan tiers get more free plays per game each day: {list}.",
  ja: "ファンランクが高いと、ゲームごとの1日の無料回数が増えます：{list}。",
  "zh-Hans": "粉丝等级越高，每个游戏每天的免费次数越多：{list}。",
  "zh-Hant": "粉絲等級越高，每款遊戲每天的免費次數越多：{list}。",
  es: "Con un nivel de fan más alto tienes más partidas gratis al día en cada juego: {list}.",
  fr: "Un niveau de fan plus élevé donne plus de parties gratuites par jour dans chaque jeu : {list}.",
  id: "Tingkat penggemar yang lebih tinggi mendapat lebih banyak permainan gratis per game tiap hari: {list}.",
  mn: "Фэний зэрэг өндөр байх тусам тоглоом бүрийн өдрийн үнэгүй тоглолт нэмэгдэнэ: {list}.",
  pt: "Níveis de fã mais altos têm mais partidas grátis por dia em cada jogo: {list}.",
  ru: "Чем выше уровень фаната, тем больше бесплатных игр в день в каждой игре: {list}.",
  th: "ระดับแฟนที่สูงขึ้นได้เล่นฟรีต่อวันมากขึ้นในแต่ละเกม: {list}",
  vi: "Cấp người hâm mộ càng cao, mỗi trò chơi càng có nhiều lượt miễn phí mỗi ngày: {list}.",
};

/** Null while the tier policy in force gives every fan the base number of free games. */
export function tierFreeGames(locale: string, policy: FanTierPolicy | null) {
  if (!policy || policy.policyVersion < STAMP_TIER_POLICY_VERSION) return null;
  const language = parseAppLocale(locale);
  const list = (["Silver", "Gold", "Platinum", "Diamond"] as const).map((tier) => `${fanTierName(language, tier)} ${policy.freeGames[tier]}`).join(" · ");
  return tierSentences[language].replace("{list}", list);
}
