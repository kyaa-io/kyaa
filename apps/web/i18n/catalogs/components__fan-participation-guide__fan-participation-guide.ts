import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m22d7fc27022b": {
    "ja": "メインメニュー",
    "zh-Hans": "主导航",
    "zh-Hant": "主導航",
    "es": "Navegación principal",
    "id": "Navigasi utama",
    "vi": "Điều hướng chính",
    "th": "การนำทางหลัก",
    "pt": "Navegação principal",
    "fr": "Navigation principale",
    ru: "Основная навигация",
    "mn": "Үндсэн навигаци"
  },
  "mbe39b4e99415": {
    "ja": "推し",
    "zh-Hans": "喜爱的艺人",
    "zh-Hant": "喜愛的藝人",
    "es": "Favoritos",
    "id": "Favorit",
    "vi": "Yêu thích",
    "th": "คนโปรด",
    "pt": "Favoritos",
    "fr": "Favoris",
    ru: "Избранное",
    "mn": "Дуртай хүмүүс"
  },
  "m35da26eb5629": {
    "ja": "参加手順",
    "zh-Hans": "参与步骤",
    "zh-Hant": "參與步驟",
    "es": "Pasos de participación",
    "id": "Langkah partisipasi",
    "vi": "Các bước tham gia",
    "th": "ขั้นตอนการเข้าร่วม",
    "pt": "Etapas de participação",
    "fr": "Étapes de participation",
    ru: "Этапы участия",
    "mn": "Оролцох алхамууд"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-participation-guide__fan-participation-guide") : messagesSource;
