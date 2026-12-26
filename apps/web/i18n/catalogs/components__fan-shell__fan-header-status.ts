import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "headerStatusStatus": {
    "ja": "推し活状況",
    "zh-Hans": "我的追星动态",
    "zh-Hant": "我的追星動態",
    "es": "Mi actividad fan",
    "id": "Aktivitas penggemar saya",
    "vi": "Hoạt động người hâm mộ",
    "th": "กิจกรรมแฟนของฉัน",
    "pt": "Minha atividade de fã",
    "fr": "Mon activité de fan",
    "ru": "Моя фан-активность",
    "mn": "Миний фэн идэвх"
  }
} as const satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-shell__fan-header-status") : messagesSource;
