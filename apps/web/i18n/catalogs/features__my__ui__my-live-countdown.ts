import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mc5067174ebb8": {
    "ja": "今後のLIVE",
    "zh-Hans": "即将开始的 LIVE",
    "zh-Hant": "即將開始的 LIVE",
    "es": "Próximo LIVE",
    "id": "LIVE mendatang",
    "vi": "LIVE sắp tới",
    "th": "LIVE ที่กำลังจะมาถึง",
    "pt": "Próxima LIVE",
    "fr": "LIVE à venir",
    ru: "Предстоящий LIVE",
    "mn": "Удахгүй болох LIVE"
  },
  "m2f551ac0b3bd": {
    "ja": "配信中",
    "zh-Hans": "正在直播",
    "zh-Hant": "正在直播",
    "es": "En directo ahora",
    "id": "Sedang LIVE",
    "vi": "Đang LIVE",
    "th": "กำลัง LIVE",
    "pt": "LIVE agora",
    "fr": "LIVE en cours",
    ru: "Прямой эфир",
    "mn": "Одоо LIVE"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__my__ui__my-live-countdown") : messagesSource;
