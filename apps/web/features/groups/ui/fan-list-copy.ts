import type { AppLocale } from "@/i18n/locales";

const copy: Record<AppLocale, { jjinfans: string; order: string; since: string }> = {
  ko: { jjinfans: "찐팬", order: "누적 스탬프 많은 순", since: "찐팬" },
  mn: { jjinfans: "Жинхэнэ фэнүүд", order: "Хамгийн олон нийт тамга", since: "Жинхэнэ фэн" },
  en: { jjinfans: "True fans", order: "Most total stamps", since: "True fan" },
  ja: { jjinfans: "熱烈ファン", order: "累計スタンプが多い順", since: "熱烈ファン" },
  "zh-Hans": { jjinfans: "真爱粉", order: "累计印章从多到少", since: "真爱粉" },
  "zh-Hant": { jjinfans: "真愛粉", order: "累計印章由多至少", since: "真愛粉" },
  es: { jjinfans: "Fans fieles", order: "Más sellos acumulados", since: "Fan fiel" },
  id: { jjinfans: "Penggemar sejati", order: "Total stempel terbanyak", since: "Penggemar sejati" },
  vi: { jjinfans: "Fan chân chính", order: "Nhiều con dấu nhất", since: "Fan chân chính" },
  th: { jjinfans: "แฟนตัวจริง", order: "แสตมป์สะสมมากที่สุด", since: "แฟนตัวจริง" },
  pt: { jjinfans: "Fãs fiéis", order: "Mais selos no total", since: "Fã fiel" },
  fr: { jjinfans: "Fans fidèles", order: "Le plus de tampons cumulés", since: "Fan fidèle" },
  ru: { jjinfans: "Преданные фанаты", order: "Больше всего штампов", since: "Преданный фанат" },
};
export const fanListCopy = (locale: AppLocale) => copy[locale];
