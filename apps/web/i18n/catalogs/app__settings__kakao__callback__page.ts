import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m7a17fb5bbdee": {
    "ja": "Kakao連携 | kyaa",
    "zh-Hans": "Kakao 连接 | kyaa",
    "zh-Hant": "Kakao 連接 | kyaa",
    "es": "Conexión con Kakao | kyaa",
    "id": "Koneksi Kakao | kyaa",
    "vi": "Kết nối Kakao | kyaa",
    "th": "การเชื่อมต่อ Kakao | kyaa",
    "pt": "Conexão com o Kakao | kyaa",
    "fr": "Connexion à Kakao | kyaa",
    ru: "Связь с Какао | kyaa",
    "mn": "Kakao холболт | kyaa"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("app__settings__kakao__callback__page") : messagesSource;
