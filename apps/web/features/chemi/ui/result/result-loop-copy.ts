import type { AppLocale } from "@/i18n/locales";
import type { LoopContent } from "@/features/chemi/domain/result-loop";

/**
 * 결과 끝 목록과 공유 수의 문구. 게임 결과·응모 화면처럼 케미 풀이 사전(ReadingCopyProvider)이 없는 곳에도 붙으므로
 * 따로 둔다. `names` 는 언어별 chemi.json 의 home 이름과 같아야 한다(result-loop-copy.test.ts).
 */
export type ResultLoopCopy = {
  creators: string;
  contents: string;
  seen: string;
  played: string;
  todayShares: string;
  weekShares: string;
  allShares: string;
  names: Record<LoopContent, string>;
};

type Row = [
  creators: string, contents: string, seen: string, played: string,
  todayShares: string, weekShares: string, allShares: string,
  fortune: string, saju: string, star: string, tarot: string, match: string, run: string,
];

const rows: Record<AppLocale, Row> = {
  ko: ["다른 최애", "다른 콘텐츠", "오늘 봤어요", "오늘 했어요",
    "오늘 {count}명이 케미 결과를 공유했어요", "이번 주 {count}명이 케미 결과를 공유했어요", "지금까지 {count}명이 케미 결과를 공유했어요",
    "오늘의 운세", "최애 사주", "별자리 운세", "오늘의 타로", "짝 맞추기", "최애 런"],
  en: ["Other favorites", "More in Chemi", "Seen today", "Played today",
    "Shared Chemi results today: {count}", "Shared Chemi results this week: {count}", "Shared Chemi results so far: {count}",
    "Daily fortune", "Star Saju", "Horoscope", "Daily tarot", "Match pairs", "Star Run"],
  ja: ["ほかの推し", "ほかのコンテンツ", "今日見た", "今日遊んだ",
    "今日ケミの結果をシェアした人数：{count}人", "今週ケミの結果をシェアした人数：{count}人", "これまでにケミの結果をシェアした人数：{count}人",
    "今日の運勢", "推しの四柱推命", "星占い", "今日のタロット", "絵合わせ", "推しラン"],
  "zh-Hans": ["其他偶像", "其他内容", "今天看过", "今天玩过",
    "今天有{count}人分享过Chemi结果", "本周有{count}人分享过Chemi结果", "已有{count}人分享过Chemi结果",
    "今日运势", "偶像八字", "星座运势", "今日塔罗", "配对游戏", "偶像跑酷"],
  "zh-Hant": ["其他偶像", "其他內容", "今天看過", "今天玩過",
    "今天有{count}人分享過Chemi結果", "本週有{count}人分享過Chemi結果", "已有{count}人分享過Chemi結果",
    "今日運勢", "偶像八字", "星座運勢", "今日塔羅", "配對遊戲", "偶像跑酷"],
  es: ["Otros favoritos", "Más en Chemi", "Visto hoy", "Jugado hoy",
    "Compartieron su resultado de Chemi hoy: {count}", "Compartieron su resultado de Chemi esta semana: {count}", "Total que compartieron su resultado de Chemi: {count}",
    "Fortuna del día", "Saju de tu ídolo", "Horóscopo", "Tarot diario", "Emparejar", "Carrera de ídolos"],
  id: ["Favorit lain", "Lainnya di Chemi", "Dilihat hari ini", "Dimainkan hari ini",
    "Yang membagikan hasil Chemi hari ini: {count}", "Yang membagikan hasil Chemi minggu ini: {count}", "Total yang membagikan hasil Chemi: {count}",
    "Ramalan hari ini", "Saju idola", "Horoskop", "Tarot hari ini", "Cari pasangan", "Lari idola"],
  vi: ["Thần tượng khác", "Thêm trong Chemi", "Đã xem hôm nay", "Đã chơi hôm nay",
    "Số người chia sẻ kết quả Chemi hôm nay: {count}", "Số người chia sẻ kết quả Chemi tuần này: {count}", "Tổng số người đã chia sẻ kết quả Chemi: {count}",
    "Vận may hôm nay", "Tứ trụ thần tượng", "Tử vi cung hoàng đạo", "Tarot hôm nay", "Ghép đôi", "Đường chạy thần tượng"],
  th: ["คนโปรดคนอื่น", "อย่างอื่นใน Chemi", "ดูแล้ววันนี้", "เล่นแล้ววันนี้",
    "วันนี้มีคนแชร์ผล Chemi {count} คน", "สัปดาห์นี้มีคนแชร์ผล Chemi {count} คน", "มีคนแชร์ผล Chemi แล้ว {count} คน",
    "ดวงวันนี้", "ดวงสี่เสาของไอดอล", "ดวงตามราศี", "ไพ่ทาโรต์วันนี้", "จับคู่", "วิ่งกับไอดอล"],
  pt: ["Outros favoritos", "Mais no Chemi", "Visto hoje", "Jogado hoje",
    "Pessoas que compartilharam um resultado do Chemi hoje: {count}", "Pessoas que compartilharam um resultado do Chemi nesta semana: {count}", "Total de pessoas que compartilharam um resultado do Chemi: {count}",
    "Sorte do dia", "Saju do seu ídolo", "Horóscopo", "Tarô do dia", "Jogo de pares", "Corrida dos ídolos"],
  fr: ["Autres favoris", "Aussi sur Chemi", "Vu aujourd’hui", "Joué aujourd’hui",
    "Résultats Chemi partagés aujourd’hui, par personnes : {count}", "Résultats Chemi partagés cette semaine, par personnes : {count}", "Personnes ayant partagé un résultat Chemi : {count}",
    "Fortune du jour", "Saju de mon idole", "Horoscope", "Tarot du jour", "Jeu de paires", "Course des idoles"],
  ru: ["Другие кумиры", "Ещё в Chemi", "Уже смотрели", "Уже играли",
    "Поделились результатом Chemi сегодня: {count}", "Поделились результатом Chemi за неделю: {count}", "Всего поделились результатом Chemi: {count}",
    "Прогноз на сегодня", "Саджу кумира", "Гороскоп", "Таро дня", "Найди пару", "Забег кумира"],
  mn: ["Бусад дуртай хүн", "Chemi дэх бусад", "Өнөөдөр үзсэн", "Өнөөдөр тоглосон",
    "Өнөөдөр {count} хүн Chemi үр дүнгээ хуваалцсан", "Энэ долоо хоногт {count} хүн Chemi үр дүнгээ хуваалцсан", "Одоогоор {count} хүн Chemi үр дүнгээ хуваалцсан",
    "Өнөөдрийн зурхай", "Дуртай хүний сажү", "Ордны зурхай", "Өнөөдрийн тарот", "Хос олох", "Дуртай хүний гүйлт"],
};

export function resultLoopCopy(locale: string): ResultLoopCopy {
  const [creators, contents, seen, played, todayShares, weekShares, allShares, fortune, saju, star, tarot, match, run] =
    rows[Object.hasOwn(rows, locale) ? (locale as AppLocale) : "en"];
  return { creators, contents, seen, played, todayShares, weekShares, allShares, names: { fortune, saju, star, tarot, match, run } };
}
