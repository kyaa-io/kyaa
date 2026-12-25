import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "me9ce14ecd1e0": {
    "ja": "kyaa オンチェーン記録 | kyaa",
    "zh-Hans": "kyaa 链上记录 | kyaa",
    "zh-Hant": "kyaa 鏈上記錄 | kyaa",
    "es": "Registros onchain de kyaa | kyaa",
    "id": "Catatan onchain kyaa | kyaa",
    "vi": "Hồ sơ onchain kyaa | kyaa",
    "th": "บันทึกออนเชนของ kyaa | kyaa",
    "pt": "Registros onchain do kyaa | kyaa",
    "fr": "Registres onchain de kyaa | kyaa",
    ru: "Записи в блокчейне kyaa | kyaa",
    "mn": "kyaa onchain бүртгэл | kyaa"
  },
  "m3a31c7871cfc": {
    "ja": "GIWA Sepoliaに記録されたkyaaのファン行動指標と検証証拠を確認できます。",
    "zh-Hans": "查看记录在 GIWA Sepolia 上的 kyaa 粉丝行为指标和验证依据。",
    "zh-Hant": "查看記錄在 GIWA Sepolia 上的 kyaa 粉絲行為指標和驗證依據。",
    "es": "Consulta las métricas y pruebas de verificación de acciones registradas en GIWA Sepolia.",
    "id": "Tinjau metrik tindakan dan bukti verifikasi yang dicatat di GIWA Sepolia.",
    "vi": "Xem chỉ số hành động và bằng chứng xác minh ghi trên GIWA Sepolia.",
    "th": "ตรวจสอบตัวชี้วัดกิจกรรมแฟนของ kyaa และหลักฐานการยืนยันที่บันทึกบน GIWA Sepolia",
    "pt": "Consulte as métricas de ações de fãs do kyaa e as evidências de verificação registradas na GIWA Sepolia.",
    "fr": "Consultez les indicateurs d’actions de fans de kyaa et les preuves de vérification enregistrées sur GIWA Sepolia.",
    ru: "Просмотрите показатели активности фанатов kyaa и подтверждения, записанные в GIWA Sepolia.",
    "mn": "GIWA Sepolia дээр бүртгэсэн kyaa фэн үйл ажиллагааны үзүүлэлт, баталгаажуулалтын нотолгоог үзээрэй."
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("app__pages__onchain__page") : messagesSource;
