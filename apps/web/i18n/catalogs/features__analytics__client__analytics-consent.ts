import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

/** GA4 consent bar. Legal wording is not final: only the policy link carries legal weight (user decision pending). */
const messagesSource = {
  "analyticsConsentQuestion": {
    "ja": "訪問統計（GA）を許可？",
    "zh-Hans": "允许访问统计（GA）？",
    "zh-Hant": "允許造訪統計（GA）？",
    "es": "¿Estadísticas (GA)?",
    "id": "Izinkan statistik (GA)?",
    "vi": "Thống kê (GA)?",
    "th": "อนุญาตสถิติ (GA)?",
    "pt": "Estatísticas (GA)?",
    "fr": "Autoriser les stats (GA) ?",
    "ru": "Статистика (GA)?",
    "mn": "Зочдын статистикийг (GA) зөвшөөрөх үү?"
  },
  "analyticsConsentPolicy": {
    "ja": "プライバシー",
    "zh-Hans": "隐私政策",
    "zh-Hant": "隱私權政策",
    "es": "Privacidad",
    "id": "Privasi",
    "vi": "Quyền riêng tư",
    "th": "ความเป็นส่วนตัว",
    "pt": "Privacidade",
    "fr": "Vie privée",
    "ru": "Приватность",
    "mn": "Нууцлал"
  },
  "analyticsConsentDecline": {
    "ja": "拒否",
    "zh-Hans": "拒绝",
    "zh-Hant": "拒絕",
    "es": "Rechazar",
    "id": "Tolak",
    "vi": "Từ chối",
    "th": "ปฏิเสธ",
    "pt": "Recusar",
    "fr": "Refuser",
    "ru": "Нет",
    "mn": "Татгалзах"
  },
  "analyticsConsentAllow": {
    "ja": "許可",
    "zh-Hans": "允许",
    "zh-Hant": "允許",
    "es": "Permitir",
    "id": "Izinkan",
    "vi": "Cho phép",
    "th": "อนุญาต",
    "pt": "Permitir",
    "fr": "Autoriser",
    "ru": "Да",
    "mn": "Зөвшөөрөх"
  },
  "analyticsConsentSettings": {
    "ja": "訪問統計の設定",
    "zh-Hans": "访问统计设置",
    "zh-Hant": "造訪統計設定",
    "es": "Estadísticas de visitas",
    "id": "Pengaturan statistik kunjungan",
    "vi": "Cài đặt thống kê truy cập",
    "th": "ตั้งค่าสถิติการเข้าชม",
    "pt": "Estatísticas de visitas",
    "fr": "Statistiques de visite",
    "ru": "Статистика посещений",
    "mn": "Зочдын статистикийн тохиргоо"
  },
  "analyticsConsentRegion": {
    "ja": "訪問統計の同意",
    "zh-Hans": "访问统计同意",
    "zh-Hant": "造訪統計同意",
    "es": "Consentimiento de estadísticas",
    "id": "Persetujuan statistik kunjungan",
    "vi": "Đồng ý thống kê truy cập",
    "th": "ความยินยอมสถิติการเข้าชม",
    "pt": "Consentimento de estatísticas",
    "fr": "Consentement aux statistiques",
    "ru": "Согласие на статистику",
    "mn": "Зочдын статистикийн зөвшөөрөл"
  },
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__analytics__client__analytics-consent") : messagesSource;

export const analyticsConsentSource = {
  question: { ko: "방문 통계(GA) 허용할까요?", en: "Allow visit stats (GA)?", key: "analyticsConsentQuestion" },
  policy: { ko: "방침", en: "Privacy", key: "analyticsConsentPolicy" },
  decline: { ko: "거부", en: "Decline", key: "analyticsConsentDecline" },
  allow: { ko: "허용", en: "Allow", key: "analyticsConsentAllow" },
  settings: { ko: "방문 통계 설정", en: "Visit statistics settings", key: "analyticsConsentSettings" },
  region: { ko: "방문 통계 동의", en: "Visit statistics consent", key: "analyticsConsentRegion" },
} as const;
