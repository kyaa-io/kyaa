import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mdafefe2ef1a5": {
    "ja": "大好きな人との瞬間を、それぞれのFan Passportに記録しましょう。",
    "zh-Hans": "在Fan Passport中记录与每位最爱共度的瞬间。",
    "zh-Hant": "在Fan Passport中記錄與每位最愛共度的瞬間。",
    "es": "Registra en un Fan Passport los momentos vividos con cada uno de tus favoritos.",
    "id": "Rekam momen LIVE bersama setiap favoritmu dalam Fan Passport.",
    "vi": "Lưu lại khoảnh khắc LIVE bên từng người bạn yêu thích trong Fan Passport.",
    "th": "บันทึกช่วงเวลา LIVE กับคนโปรดแต่ละคนใน Fan Passport",
    "pt": "Registre os momentos com cada um dos seus favoritos em um Fan Passport.",
    "fr": "Conservez vos moments avec chacun de vos artistes préférés dans un Fan Passport.",
    ru: "Записывайте моменты с каждым из ваших любимых персонажей в Fan Passport.",
    "mn": "Дуртай хүн бүртэйгээ өнгөрүүлсэн мөчүүдээ Fan Passport-доо тэмдэглээрэй."
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__pwa-manifest") : messagesSource;
