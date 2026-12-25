import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m115ef1f104f6": {
    "ja": "ページを読み込んでいます。",
    "zh-Hans": "正在加载此页面。",
    "zh-Hant": "正在載入此頁面。",
    "es": "Cargando esta página.",
    "id": "Memuat halaman ini.",
    "vi": "Đang tải trang.",
    "th": "กำลังโหลดหน้านี้",
    "pt": "Carregando esta página.",
    "fr": "Chargement de cette page.",
    ru: "Загрузка этой страницы.",
    "mn": "Энэ хуудсыг ачаалж байна."
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-ui__fan-route-loading") : messagesSource;
