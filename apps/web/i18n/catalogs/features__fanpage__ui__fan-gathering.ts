import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m77068e9efddb": {
    "ja": "ファンキャラクター",
    "zh-Hans": "粉丝角色",
    "zh-Hant": "粉絲角色",
    "es": "Personajes de fans",
    "id": "Karakter fan",
    "vi": "Nhân vật fan đồng hành",
    "th": "ตัวละครแฟนคลับ",
    "pt": "Personagens dos fãs",
    "fr": "Personnages des fans",
    ru: "Фан-персонажи",
    "mn": "Фэн дүрүүд"
  },
  "m25a5ce8b9549": {
    "ja": "集まったファン",
    "zh-Hans": "汇聚的粉丝",
    "zh-Hant": "匯聚的粉絲",
    "es": "Fans unidos",
    "id": "Penggemar, berkumpul bersama",
    "vi": "Nơi fan gặp nhau",
    "th": "พื้นที่รวมตัวของแฟนๆ",
    "pt": "Fãs reunidos",
    "fr": "Les fans se retrouvent",
    ru: "Фанаты, объединенные вместе",
    "mn": "Нэг дор цугларсан фэнүүд"
  },
  "mae1619294e22": {
    "ja": "参加中のファンはまだいません。",
    "zh-Hans": "尚无粉丝加入。",
    "zh-Hant": "尚無粉絲加入。",
    "es": "Aún no se ha unido ningún fan.",
    "id": "Belum ada penggemar yang bergabung.",
    "vi": "Chưa có fan nào tham gia.",
    "th": "ยังไม่มีแฟนเข้าร่วม",
    "pt": "Nenhum fã entrou ainda.",
    "fr": "Aucun fan n’a encore rejoint la communauté.",
    ru: "Пока к сайту не присоединилось ни одного фаната.",
    "mn": "Одоогоор нэгдсэн фэн алга."
  },
  "mfe31d3c0a45b": {
    "ja": "視差効果を減らす設定オン",
    "zh-Hans": "已开启减少动态效果",
    "zh-Hant": "已開啓減少動態效果",
    "es": "Movimiento reducido activado",
    "id": "Gerakan dikurangi",
    "vi": "Đã bật giảm chuyển động",
    "th": "เปิดโหมดลดการเคลื่อนไหวแล้ว",
    "pt": "Movimento reduzido ativado",
    "fr": "Réduction des animations activée",
    ru: "Сниженная подвижность на",
    "mn": "Хөдөлгөөнийг багасгасан"
  },
  "m5ef423b8bcda": {
    "ja": "動きを再開",
    "zh-Hans": "继续动态效果",
    "zh-Hant": "繼續動態效果",
    "es": "Reanudar movimiento",
    "id": "Lanjutkan gerakan",
    "vi": "Tiếp tục chuyển động",
    "th": "เล่นการเคลื่อนไหวต่อ",
    "pt": "Retomar movimento",
    "fr": "Reprendre l’animation",
    ru: "Возобновить движение",
    "mn": "Хөдөлгөөнийг үргэлжлүүлэх"
  },
  "m66befff9ece7": {
    "ja": "動きを一時停止",
    "zh-Hans": "暂停动态效果",
    "zh-Hant": "暫停動態效果",
    "es": "Pausar movimiento",
    "id": "Jeda gerakan",
    "vi": "Tạm dừng chuyển động",
    "th": "หยุดการเคลื่อนไหวชั่วคราว",
    "pt": "Pausar movimento",
    "fr": "Mettre l’animation en pause",
    ru: "Пауза движения",
    "mn": "Хөдөлгөөнийг түр зогсоох"
  },
  "m72cd99c57af2": {
    "ja": "いいね・Passportのファン {0}人",
    "zh-Hans": "点赞·Passport 粉丝 {0} 位",
    "zh-Hant": "按讚·Passport 粉絲 {0} 位",
    "es": "{0} fans por Me gusta o Passport",
    "id": "{0} penggemar lewat suka atau Passport",
    "vi": "{0} fan qua lượt thích hoặc Passport",
    "th": "แฟนจากถูกใจหรือ Passport {0} คน",
    "pt": "{0} fãs por curtida ou Passport",
    "fr": "{0} fans par J’aime ou Passport",
    ru: "Фанаты по лайку или Passport: {0}",
    "mn": "Таалагдсан эсвэл Passport-оор {0} фэн"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__fanpage__ui__fan-gathering") : messagesSource;
