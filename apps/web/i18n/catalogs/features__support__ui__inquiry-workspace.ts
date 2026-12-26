import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m6d751920c46e": {
    "ja": "問い合わせの会話",
    "zh-Hans": "咨询对话",
    "zh-Hant": "咨詢對話",
    "es": "Conversación",
    "id": "Percakapan",
    "vi": "Cuộc trò chuyện",
    "th": "การสนทนา",
    "pt": "Conversa",
    "fr": "Conversation",
    ru: "Беседа",
    "mn": "Яриа"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__support__ui__inquiry-workspace") : messagesSource;
