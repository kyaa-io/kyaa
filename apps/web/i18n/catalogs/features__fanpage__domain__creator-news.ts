import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m26082a2169cd": {
    "ja": "写真の更新",
    "zh-Hans": "照片动态",
    "zh-Hant": "照片動態",
    "es": "Novedad con foto",
    "id": "Pembaruan foto",
    "vi": "Cập nhật ảnh",
    "th": "อัปเดตรูปภาพ",
    "pt": "Novidade com foto",
    "fr": "Actualité photo",
    ru: "Обновление фото",
    "mn": "Зургийн шинэчлэл"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__fanpage__domain__creator-news") : messagesSource;
