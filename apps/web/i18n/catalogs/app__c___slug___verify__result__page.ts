import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m22b4909b0f7e": {
    "ja": "推し",
    "zh-Hans": "喜爱的艺人",
    "zh-Hant": "喜愛的藝人",
    "es": "tu artista favorito",
    "id": "favorit Anda",
    "vi": "nghệ sĩ yêu thích",
    "th": "คนโปรดของคุณ",
    "pt": "seu favorito",
    "fr": "votre favori",
    ru: "ваш любимый",
    "mn": "таны дуртай бүтээгч"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("app__c___slug___verify__result__page") : messagesSource;
