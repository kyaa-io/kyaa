import type { AppLocale } from "@/i18n/locales";

type Copy = Readonly<{ excluded: string; total: string }>;
const copy: Record<AppLocale, Copy> = {
  ko: { excluded: "등급 계산 제외", total: "기록 {total} (등급 반영 {counted})" },
  en: { excluded: "Not counted for tier", total: "Records {total} (counted for tier: {counted})" },
  ja: { excluded: "ランク計算の対象外", total: "記録{total}（ランクに反映{counted}）" },
  "zh-Hans": { excluded: "不计入等级", total: "记录 {total}（计入等级 {counted}）" },
  "zh-Hant": { excluded: "不計入等級", total: "紀錄 {total}（計入等級 {counted}）" },
  es: { excluded: "No cuenta para el nivel", total: "Registros: {total} (cuentan para el nivel: {counted})" },
  id: { excluded: "Tidak dihitung untuk tingkat", total: "Catatan: {total} (dihitung untuk tingkat: {counted})" },
  vi: { excluded: "Không tính vào hạng", total: "Bản ghi: {total} (tính vào hạng: {counted})" },
  th: { excluded: "ไม่นับในระดับ", total: "บันทึก {total} (นับในระดับ {counted})" },
  pt: { excluded: "Não conta para o nível", total: "Registros: {total} (contam para o nível: {counted})" },
  fr: { excluded: "Hors calcul du niveau", total: "Historique : {total} (compté pour le niveau : {counted})" },
  ru: { excluded: "Не учитывается в уровне", total: "Записи: {total} (учтено в уровне: {counted})" },
  mn: { excluded: "Зэрэглэлд тооцогдохгүй", total: "Бүртгэл {total} (зэрэглэлд тооцсон {counted})" },
};

export const stampTierExcludedText = (locale: AppLocale) => copy[locale].excluded;
export const stampTierTotalText = (locale: AppLocale, total: number, counted: number) =>
  copy[locale].total.replace("{total}", total.toLocaleString(locale)).replace("{counted}", counted.toLocaleString(locale));
