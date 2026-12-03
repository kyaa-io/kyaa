import type { AppLocale } from "@/i18n/locales";

export const mobileSettingsCopy = {
  ko: ["설정", "언어 설정", "전체 보기"],
  en: ["Settings", "Language", "View all"],
  ja: ["設定", "言語設定", "すべて見る"],
  "zh-Hans": ["设置", "语言设置", "查看全部"],
  "zh-Hant": ["設定", "語言設定", "查看全部"],
  es: ["Configuración", "Idioma", "Ver todo"],
  id: ["Pengaturan", "Bahasa", "Lihat semua"],
  vi: ["Cài đặt", "Ngôn ngữ", "Xem tất cả"],
  th: ["การตั้งค่า", "ภาษา", "ดูทั้งหมด"],
  pt: ["Configurações", "Idioma", "Ver tudo"],
  fr: ["Paramètres", "Langue", "Tout voir"],
  ru: ["Настройки", "Язык", "Показать все"],
  mn: ["Тохиргоо", "Хэл", "Бүгдийг харах"],
} satisfies Record<AppLocale, readonly [string, string, string]>;
