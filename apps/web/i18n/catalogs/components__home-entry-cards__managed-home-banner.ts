import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "me0d4dde550fa": {
    "ja": "定期LIVE",
    "zh-Hans": "定期 LIVE",
    "zh-Hant": "定期 LIVE",
    "es": "LIVE regular",
    "id": "LIVE rutin",
    "vi": "LIVE định kỳ",
    "th": "LIVE ประจำ",
    "pt": "LIVE regular",
    "fr": "LIVE régulier",
    ru: "Обычный LIVE",
    "mn": "Тогтмол LIVE"
  },
  "m11331552a52b": {
    "ja": "kyaaのお知らせ",
    "zh-Hans": "kyaa 动态",
    "zh-Hant": "kyaa 動態",
    "es": "Novedades de kyaa",
    "id": "Kabar kyaa",
    "vi": "Tin kyaa",
    "th": "ข่าว kyaa",
    "pt": "Notícias do kyaa",
    "fr": "Actualités de kyaa",
    ru: "Новости kyaa",
    "mn": "kyaa мэдээ"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__home-entry-cards__managed-home-banner") : messagesSource;
