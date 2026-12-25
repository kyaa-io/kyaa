import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m1dcdb3d77594": {
    "ja": "ログイン後に確認",
    "zh-Hans": "登录后查看",
    "zh-Hant": "登入後查看",
    "es": "Inicia sesión para ver",
    "id": "Masuk untuk melihat",
    "vi": "Đăng nhập để xem",
    "th": "เข้าสู่ระบบเพื่อดู",
    "pt": "Entre para ver",
    "fr": "Connectez-vous pour voir",
    ru: "Войдите, чтобы посмотреть",
    "mn": "Харахын тулд нэвтрэх"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-ui__fan-locked-value") : messagesSource;
