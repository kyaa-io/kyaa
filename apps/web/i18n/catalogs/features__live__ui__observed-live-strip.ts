import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m5faa6bee45bd": {
    "ja": "LIVE配信中",
    "zh-Hans": "正在 LIVE",
    "zh-Hant": "正在 LIVE",
    "es": "En directo ahora",
    "id": "Sedang LIVE",
    "vi": "Đang LIVE",
    "th": "LIVE ตอนนี้",
    "pt": "LIVE agora",
    "fr": "LIVE en cours",
    ru: "Прямой эфир",
    "mn": "Одоо LIVE"
  },
  "md4cec06a6176": {
    "ja": "次のLIVE",
    "zh-Hans": "下一场 LIVE",
    "zh-Hant": "下一場 LIVE",
    "es": "Próximo LIVE",
    "id": "LIVE berikutnya",
    "vi": "LIVE tiếp theo",
    "th": "LIVE ถัดไป",
    "pt": "Próxima LIVE",
    "fr": "LIVE suivant",
    ru: "Предстоящие LIVE",
    "mn": "Дараагийн LIVE"
  },
  "mc3e79a000f51": {
    "ja": "新しいタブ",
    "zh-Hans": "新标签页",
    "zh-Hant": "新標籤頁",
    "es": "pestaña nueva",
    "id": "tab baru",
    "vi": "thẻ mới",
    "th": "แท็บใหม่",
    "pt": "nova aba",
    "fr": "nouvel onglet",
    ru: "новая вкладка",
    "mn": "шинэ таб"
  },
  "m7ce4b315a780": {
    "ja": "{0}で見る",
    "zh-Hans": "在 {0} 观看",
    "zh-Hant": "在 {0} 觀看",
    "es": "Ver en {0}",
    "id": "Tonton di {0}",
    "vi": "Xem trên {0}",
    "th": "รับชมบน {0}",
    "pt": "Assistir em {0}",
    "fr": "Regarder sur {0}",
    ru: "Смотрите на {0}",
    "mn": "{0} дээр үзэх"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__live__ui__observed-live-strip") : messagesSource;
