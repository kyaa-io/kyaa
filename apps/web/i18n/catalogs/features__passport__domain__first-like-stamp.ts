import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mad51ebdd321b": {
    "ja": "最初のいいね",
    "zh-Hans": "首次点赞",
    "zh-Hant": "首次點贊",
    "es": "Primer Me gusta",
    "id": "Suka Pertama",
    "vi": "Lượt thích đầu tiên",
    "th": "ถูกใจครั้งแรก",
    "pt": "Primeira curtida",
    "fr": "Premier J’aime",
    ru: "Первый лайк",
    "mn": "Анхны таалагдсан"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__passport__domain__first-like-stamp") : messagesSource;
