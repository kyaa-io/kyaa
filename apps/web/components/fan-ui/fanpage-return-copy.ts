import type { AppLocale } from "@/i18n/locales";

/** The label of the way back to the fan page a fan came from, shown after Passport issuance and on the Passport. */
const labels: Record<AppLocale, (name: string) => string> = {
  ko: (name) => `${name} 팬페이지로`,
  en: (name) => `Back to ${name} fan page`,
  ja: (name) => `${name}のファンページへ`,
  "zh-Hans": (name) => `返回${name}粉丝页面`,
  "zh-Hant": (name) => `返回${name}粉絲頁面`,
  es: (name) => `Volver a la página de fans de ${name}`,
  id: (name) => `Kembali ke halaman penggemar ${name}`,
  vi: (name) => `Về trang người hâm mộ của ${name}`,
  th: (name) => `กลับไปหน้าแฟนคลับ ${name}`,
  pt: (name) => `Voltar à página de fãs de ${name}`,
  fr: (name) => `Retour à la page de fans de ${name}`,
  ru: (name) => `Назад на страницу фанатов ${name}`,
  mn: (name) => `${name} фэн хуудас руу буцах`,
};

export function fanPageReturnLabel(locale: AppLocale, name: string): string {
  return labels[locale](name);
}
