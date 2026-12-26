import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m78f7fe6d9b7c": {
    "ja": "新しいウィンドウで開く",
    "zh-Hans": "在新窗口中打开",
    "zh-Hant": "在新窗口中打開",
    "es": "se abre en una ventana nueva",
    "id": "terbuka di jendela baru",
    "vi": "mở trong cửa sổ mới",
    "th": "เปิดในหน้าต่างใหม่",
    "pt": "abre em uma nova janela",
    "fr": "s’ouvre dans une nouvelle fenêtre",
    ru: "открывается в новом окне",
    "mn": "шинэ цонхонд нээгдэнэ"
  },
  "mSourceViewOn": {
    "ja": "{0}で見る",
    "zh-Hans": "在 {0} 上查看",
    "zh-Hant": "在 {0} 上查看",
    "es": "Ver en {0}",
    "id": "Lihat di {0}",
    "vi": "Xem trên {0}",
    "th": "ดูบน {0}",
    "pt": "Ver no {0}",
    "fr": "Voir sur {0}",
    ru: "Смотреть в {0}",
    "mn": "{0} дээр үзэх"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__notice__notice-body") : messagesSource;
