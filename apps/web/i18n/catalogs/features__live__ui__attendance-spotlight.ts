import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m6c981491f2d7": {
    "ja": "出席登録受付中",
    "zh-Hans": "现可登记出席",
    "zh-Hant": "現可登記出席",
    "es": "REGISTRO DE ASISTENCIA ABIERTO",
    "id": "CHECK-IN DIBUKA",
    "vi": "ĐÃ MỞ ĐIỂM DANH",
    "th": "เปิดให้เช็กอินแล้ว",
    "pt": "CHECK-IN ABERTO",
    "fr": "POINTAGE OUVERT",
    ru: "ОТМЕТКА О ПОСЕЩЕНИИ ОТКРЫТА",
    "mn": "ИРЦ НЭЭЛТТЭЙ"
  },
  "m1a8044462ad1": {
    "ja": "今日のLIVEへの参加を記録しましょう。",
    "zh-Hans": "正在看LIVE？记录你的出席吧。",
    "zh-Hant": "正在看LIVE？記錄你的出席吧。",
    "es": "¿Estás en el LIVE? Registra tu asistencia.",
    "id": "Hadir di LIVE? Catat kehadiranmu.",
    "vi": "Bạn đang xem LIVE? Hãy ghi nhận sự có mặt của mình.",
    "th": "ดู LIVE อยู่ใช่ไหม? บันทึกการเข้าร่วมได้เลย",
    "pt": "Está no LIVE? Registre sua presença.",
    "fr": "Vous êtes au LIVE ? Enregistrez votre présence.",
    ru: "Ищете LIVE? Сделайте это официально.",
    "mn": "LIVE-д ирсэн үү? Албан ёсоор бүртгүүлээрэй."
  },
  "m387239bdda6b": {
    "ja": " まで",
    "zh-Hans": " 截止",
    "zh-Hant": " 截止",
    "es": " · Cierre",
    "id": " · Ditutup",
    "vi": " · Kết thúc",
    "th": " · ปิดรับ",
    "pt": " · Encerramento",
    "fr": " · Clôture",
    ru: " · Закрывает",
    "mn": " · Хаагдах"
  },
  "mc3ee95588d2b": {
    "ja": "Fan Codeを入力",
    "zh-Hans": "输入Fan Code",
    "zh-Hant": "輸入Fan Code",
    "es": "Introducir Fan Code",
    "id": "Masukkan Fan Code",
    "vi": "Nhập Fan Code",
    "th": "กรอก Fan Code",
    "pt": "Digitar Fan Code",
    "fr": "Saisir le Fan Code",
    ru: "Ввести Fan Code",
    "mn": "Fan Code оруулах"
  },
  "mc708ece152e0": {
    "ja": "Fan Passportがあれば予約なしで参加できます",
    "zh-Hans": "持有Fan Passport即可免预约参与",
    "zh-Hant": "持有Fan Passport即可免預約參加",
    "es": "Con un Fan Passport no necesitas reserva",
    "id": "Tidak perlu reservasi jika punya Fan Passport",
    "vi": "Có Fan Passport thì không cần đặt chỗ",
    "th": "มี Fan Passport ก็เข้าร่วมได้โดยไม่ต้องจอง",
    "pt": "Com um Fan Passport, não é preciso reservar",
    "fr": "Aucune réservation nécessaire avec un Fan Passport",
    ru: "С Fan Passport бронирование не требуется",
    "mn": "Fan Passport-той бол захиалга шаардлагагүй"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__live__ui__attendance-spotlight") : messagesSource;
