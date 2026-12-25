import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mef20a49f2ebc": {
    "ja": "予約済み",
    "zh-Hans": "已预约",
    "zh-Hant": "已預約",
    "es": "Reservado",
    "id": "Dipesan",
    "vi": "Đã đặt",
    "th": "จองแล้ว",
    "pt": "Reservadas",
    "fr": "Réservé",
    ru: "Сдержанный",
    "mn": "Захиалсан"
  },
  "m97fcbcf49b2e": {
    "ja": "自分の予約",
    "zh-Hans": "我的预约",
    "zh-Hant": "我的預約",
    "es": "Mi reserva",
    "id": "Reservasi saya",
    "vi": "Đặt chỗ của tôi",
    "th": "การจองของฉัน",
    "pt": "Minha reserva",
    "fr": "Ma réservation",
    ru: "Моя бронь",
    "mn": "Миний захиалга"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__live__ui__live-reservation-mark") : messagesSource;
