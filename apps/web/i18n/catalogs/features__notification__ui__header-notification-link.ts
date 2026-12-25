import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "headerUnreadNotifications": { "ja": "未読{0}件", "zh-Hans": "{0} 条未读", "zh-Hant": "{0} 則未讀", "es": "{0} sin leer", "id": "{0} belum dibaca", "vi": "{0} chưa đọc", "th": "ยังไม่อ่าน {0} รายการ", "pt": "{0} não lidas", "fr": "{0} non lues", "ru": "Непрочитанных: {0}", "mn": "{0} уншаагүй"},
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__notification__ui__header-notification-link") : messagesSource;
