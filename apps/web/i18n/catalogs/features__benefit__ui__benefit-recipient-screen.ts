import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mbc7de4d7d8e3": {
    "ja": "個人情報の収集と利用",
    "zh-Hans": "个人信息的收集和使用",
    "zh-Hant": "個人資訊的收集和使用",
    "es": "Recopilación y uso de información personal",
    "id": "Pengumpulan dan penggunaan informasi pribadi",
    "vi": "Thu thập và sử dụng thông tin cá nhân",
    "th": "การเก็บรวบรวมและใช้ข้อมูลส่วนบุคคล",
    "pt": "Coleta e uso de informações pessoais",
    "fr": "Collecte et utilisation des informations personnelles",
    ru: "Сбор и использование персональных данных",
    "mn": "Хувийн мэдээллийг цуглуулж, ашиглах"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__benefit__ui__benefit-recipient-screen") : messagesSource;
