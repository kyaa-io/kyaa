import type { AppLocale } from "../locales";

/** 원문 표식: 선택 언어 번역 없이 원문을 보일 때(original), 기계 번역을 보일 때(translated). */
export const originalMarkCopy: Record<AppLocale, { original: string; translated: string }> = {
  ko: { original: "원문", translated: "번역" },
  en: { original: "Original", translated: "Translated" },
  ja: { original: "原文", translated: "翻訳" },
  "zh-Hans": { original: "原文", translated: "译文" },
  "zh-Hant": { original: "原文", translated: "譯文" },
  es: { original: "Original", translated: "Traducido" },
  id: { original: "Teks asli", translated: "Terjemahan" },
  vi: { original: "Bản gốc", translated: "Bản dịch" },
  th: { original: "ต้นฉบับ", translated: "แปลแล้ว" },
  pt: { original: "Original", translated: "Traduzido" },
  fr: { original: "Original", translated: "Traduit" },
  ru: { original: "Оригинал", translated: "Перевод" },
  mn: { original: "Эх бичвэр", translated: "Орчуулга" },
};
