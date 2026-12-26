import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m94974679aba5": {
    "ja": "本文へスキップ",
    "zh-Hans": "跳至内容",
    "zh-Hant": "跳至內容",
    "es": "Ir al contenido",
    "id": "Lewati ke konten",
    "vi": "Chuyển đến nội dung",
    "th": "ข้ามไปยังเนื้อหา",
    "pt": "Pular para o conteúdo",
    "fr": "Aller au contenu",
    ru: "Перейти к содержимому",
    "mn": "Агуулга руу шилжих"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-shell__focus-flow-frame") : messagesSource;
