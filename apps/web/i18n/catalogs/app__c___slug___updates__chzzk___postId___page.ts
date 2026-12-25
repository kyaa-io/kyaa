import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mafa93c1c71bf": {
    "ja": "すべてのお知らせ",
    "zh-Hans": "所有动态",
    "zh-Hant": "所有動態",
    "es": "Todas las novedades",
    "id": "Semua kabar",
    "vi": "Tất cả tin mới",
    "th": "ข่าวสารทั้งหมด",
    "pt": "Todas as novidades",
    "fr": "Toutes les actualités",
    ru: "Все обновления",
    "mn": "Бүх шинэчлэл"
  },
  "m451dc28c270a": {
    "ja": "このお知らせを読み込めませんでした",
    "zh-Hans": "无法加载此动态",
    "zh-Hant": "無法載入此動態",
    "es": "No pudimos cargar esta novedad",
    "id": "Tidak dapat memuat kabar ini",
    "vi": "Không thể tải tin này",
    "th": "ไม่สามารถโหลดข่าวนี้ได้",
    "pt": "Não foi possível carregar esta novidade",
    "fr": "Impossible de charger cette actualité",
    ru: "Не удалось загрузить это обновление.",
    "mn": "Энэ шинэчлэлийг ачаалж чадсангүй"
  },
  "m95155b6fa4d3": {
    "ja": "CHZZK",
    "zh-Hans": "CHZZK",
    "zh-Hant": "CHZZK",
    "es": "CHZZK",
    "id": "CHZZK",
    "vi": "CHZZK",
    "th": "CHZZK",
    "pt": "CHZZK",
    "fr": "CHZZK",
    ru: "CHZZK",
    "mn": "CHZZK"
  },
  "m5df212fc0241": {
    "ja": "しばらくしてからもう一度開いてください。",
    "zh-Hans": "请稍后重试。",
    "zh-Hant": "請稍後重試。",
    "es": "Inténtalo de nuevo en breve. ",
    "id": "Coba lagi sebentar lagi. ",
    "vi": "Vui lòng thử lại sau giây lát. ",
    "th": "โปรดลองอีกครั้งในอีกสักครู่ ",
    "pt": "Tente novamente em instantes. ",
    "fr": "Réessayez dans quelques instants. ",
    ru: "Пожалуйста, попробуйте еще раз чуть позже. ",
    "mn": "Түр хүлээгээд дахин оролдоно уу."
  },
  "me04e9ef06943": {
    "ja": "CHZZKで見る（新しいウィンドウ）",
    "zh-Hans": "在 CHZZK 查看（新窗口）",
    "zh-Hant": "在 CHZZK 查看（新窗口）",
    "es": "Ver en CHZZK (ventana nueva)",
    "id": "Lihat di CHZZK (jendela baru)",
    "vi": "Xem trên CHZZK (cửa sổ mới)",
    "th": "ดูบน CHZZK (หน้าต่างใหม่)",
    "pt": "Ver no CHZZK (nova janela)",
    "fr": "Voir sur CHZZK (nouvelle fenêtre)",
    ru: "Просмотреть на CHZZK (в новом окне)",
    "mn": "CHZZK дээр үзэх (шинэ цонх)"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("app__c___slug___updates__chzzk___postId___page") : messagesSource;
