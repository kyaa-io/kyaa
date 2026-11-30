import type { AppLocale } from "@/i18n/locales";

export const goodsMenuLabel: Record<AppLocale, string> = {
  ko: "굿즈",
  en: "Merch",
  ja: "グッズ",
  "zh-Hans": "周边",
  "zh-Hant": "周邊",
  es: "Merch",
  id: "Merch",
  vi: "Vật phẩm",
  th: "สินค้าที่ระลึก",
  pt: "Produtos",
  fr: "Goodies",
  ru: "Мерч",
  mn: "Мерч",
};

const mileageBalance: Record<AppLocale, string> = {
  ko: "마일리지: {amount}", en: "Mileage: {amount}",
  ja: "マイル：{amount}", "zh-Hans": "里程：{amount}", "zh-Hant": "里程：{amount}",
  es: "Millas: {amount}", id: "Mileage: {amount}", vi: "Dặm: {amount}",
  th: "ไมล์: {amount}", pt: "Milhas: {amount}", fr: "Miles : {amount}",
  ru: "Мили: {amount}", mn: "Миль: {amount}",
};

export function goodsMileageBalance(locale: AppLocale, points: number) {
  const amount = new Intl.NumberFormat(locale, { useGrouping: "always" }).format(points);
  return mileageBalance[locale].replace("{amount}", amount);
}
