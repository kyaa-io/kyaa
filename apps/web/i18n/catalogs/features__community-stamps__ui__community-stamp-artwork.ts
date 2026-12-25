import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m8a61cccb79fa": {
    "ja": "スタンプ",
    "zh-Hans": "印章",
    "zh-Hant": "印章",
    "es": "Sello",
    "id": "Stempel",
    "vi": "Con dấu",
    "th": "ตราประทับ",
    "pt": "Carimbo",
    "fr": "Tampon",
    ru: "Stamp",
    "mn": "Тамга"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__community-stamps__ui__community-stamp-artwork") : messagesSource;
