import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m827eba9cc92d": {
    "ja": "最近のアクティビティ",
    "zh-Hans": "近期活动",
    "zh-Hant": "近期活動",
    "es": "Actividad reciente",
    "id": "Aktivitas terkini",
    "vi": "Hoạt động gần đây",
    "th": "กิจกรรมล่าสุด",
    "pt": "Atividades recentes",
    "fr": "Activité récente",
    ru: "Последние события",
    "mn": "Сүүлийн идэвх"
  },
  "mcacf27040a99": {
    "ja": "Instagramで見る（新しいウィンドウ）",
    "zh-Hans": "在Instagram查看，新窗口",
    "zh-Hant": "在Instagram查看，新窗口",
    "es": "Ver en Instagram, nueva ventana",
    "id": "Lihat di Instagram, jendela baru",
    "vi": "Xem trên Instagram, cửa sổ mới",
    "th": "ดูบน Instagram, หน้าต่างใหม่",
    "pt": "Ver no Instagram, nova janela",
    "fr": "Voir sur Instagram, nouvelle fenêtre",
    ru: "Просмотреть на Instagram , новое окно",
    "mn": "Instagram дээр үзэх, шинэ цонх"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__instagram-recent-activity") : messagesSource;
