import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "md11237bb6700": {
    "ja": "プレビューを一時停止",
    "zh-Hans": "暂停预览",
    "zh-Hant": "暫停預覽",
    "es": "Pausar vista previa",
    "id": "Jeda pratinjau",
    "vi": "Tạm dừng bản xem trước",
    "th": "หยุดตัวอย่างชั่วคราว",
    "pt": "Pausar prévia",
    "fr": "Mettre l’aperçu en pause",
    ru: "Пауза Предварительный просмотр",
    "mn": "Урьдчилан харалтыг түр зогсоох"
  },
  "me0d54a2436d2": {
    "ja": "プレビューを再生",
    "zh-Hans": "播放预览",
    "zh-Hant": "播放預覽",
    "es": "Reproducir vista previa",
    "id": "Putar pratinjau",
    "vi": "Phát bản xem trước",
    "th": "เล่นตัวอย่าง",
    "pt": "Reproduzir prévia",
    "fr": "Lire l’aperçu",
    ru: "Предварительный просмотр игры",
    "mn": "Урьдчилан харалтыг тоглуулах"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__active-preview-video") : messagesSource;
