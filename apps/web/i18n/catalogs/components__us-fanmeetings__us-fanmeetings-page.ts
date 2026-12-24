import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "mddfc05395797": {
    "ja": "ファン活動の記録",
    "zh-Hans": "粉丝活动记录",
    "zh-Hant": "粉絲活動記錄",
    "es": "Un registro de las actividades de los fans",
    "id": "Catatan aktivitas fan",
    "vi": "Bản ghi hoạt động fan",
    "th": "บันทึกกิจกรรมแฟนคลับ",
    "pt": "Um registro de atividades de fãs",
    "fr": "Un historique des activités de fans",
    ru: "Запись о деятельности фанатов"

  },
  "m3ac21cee1000": {
    "ja": "Fan Passportの活動記録を活用して、\n今後のキャンペーンやファン体験を企画できます。",
    "zh-Hans": "使用Fan Passport活动记录\n策划未来的活动和粉丝体验。",
    "zh-Hant": "使用Fan Passport活動記錄\n規劃未來的活動和粉絲體驗。",
    "es": "Usa los registros de actividad del Fan Passport\npara planificar futuras campañas y experiencias para fans.",
    "id": "Gunakan catatan aktivitas Fan Passport\nuntuk merencanakan kampanye dan pengalaman fan berikutnya.",
    "vi": "Dùng bản ghi hoạt động trong Fan Passport\nđể cùng lên kế hoạch cho chiến dịch và trải nghiệm fan tiếp theo.",
    "th": "ใช้บันทึกกิจกรรม Fan Passport\nวางแผนแคมเปญและประสบการณ์แฟนในอนาคต",
    "pt": "Use os registros do Fan Passport\npara planejar futuras campanhas e experiências para fãs.",
    "fr": "Utilisez les activités du Fan Passport\npour préparer vos prochaines campagnes et expériences pour les fans.",
    ru: "Используйте записи об активности в Fan Passport\nпланировать будущие кампании и мероприятия для фанатов."

  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__us-fanmeetings__us-fanmeetings-page") : messagesSource;
