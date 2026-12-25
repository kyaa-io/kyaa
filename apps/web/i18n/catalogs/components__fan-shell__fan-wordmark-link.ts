import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mae9332c916d9": {
    "ja": "kyaaホーム",
    "zh-Hans": "kyaa 首页",
    "zh-Hant": "kyaa 首頁",
    "es": "Inicio de kyaa",
    "id": "Beranda kyaa",
    "vi": "Trang chủ kyaa",
    "th": "หน้าแรก kyaa",
    "pt": "Página inicial do kyaa",
    "fr": "Accueil kyaa",
    ru: "kyaa дом",
    "mn": "kyaa нүүр"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-shell__fan-wordmark-link") : messagesSource;
