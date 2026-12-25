import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m2ffacf60eac4": {
    "ja": "{0} {1}獲得",
    "zh-Hans": "获得 {0} {1}",
    "zh-Hant": "獲得 {0} {1}",
    "es": "{0} {1} obtenidos",
    "id": "Memperoleh {0} {1}",
    "vi": "Nhận được {0} {1}",
    "th": "ได้รับ {0} {1}",
    "pt": "{0} {1} ganhos",
    "fr": "{0} {1} obtenus",
    ru: "{0} {1} заработан",
    "mn": "{0} {1} авсан"
  },
  "ma6f6c98a5da9": {
    "ja": "{0} {1} スタンプ、{2}、{3} {4}獲得",
    "zh-Hans": "{0} {1} 印章，{2}，获得 {3} {4}",
    "zh-Hant": "{0} {1} 印章，{2}，獲得 {3} {4}",
    "es": "Sello {0} {1}, {2}, {3} {4} obtenidos",
    "id": "{0} {1} stempel, {2}, memperoleh {3} {4}",
    "vi": "{0} {1} con dấu, {2}, nhận được {3} {4}",
    "th": "ได้รับ {0} {1} ตราประทับ, {2}, {3} {4}",
    "pt": "{0} {1} carimbo, {2}, {3} {4} ganhos",
    "fr": "{0} {1} tampon, {2}, {3} {4} obtenus",
    ru: "{0} Stamp {1} , {2} , {3} {4} заработано",
    "mn": "{0} {1} Тамга, {2}, {3} {4} авсан"
  },
  "mca74f42669ae": {
    "ja": "ファン",
    "zh-Hans": "粉丝",
    "zh-Hant": "粉絲",
    "es": "FAN",
    "id": "PENGGEMAR",
    "vi": "NGƯỜI HÂM MỘ",
    "th": "แฟนคลับ",
    "pt": "FÃ",
    "fr": "FAN",
    ru: "ФАНАТ",
    "mn": "ФЭН"
  },
  "m045a5cc4ee53": {
    "ja": "{0}件中、最新9件を表示",
    "zh-Hans": "共 {0} 项，显示最新 9 项",
    "zh-Hant": "共 {0} 項，顯示最新 9 項",
    "es": "Se muestran los 9 más recientes de {0}",
    "id": "Menampilkan 9 terbaru dari {0}",
    "vi": "Hiển thị 9 mục mới nhất trong {0}",
    "th": "แสดง 9 รายการล่าสุดจาก {0}",
    "pt": "Mostrando os 9 mais recentes de {0}",
    "fr": "Affichage des 9 éléments les plus récents sur {0}",
    ru: "Отображаются последние 9 записей {0}",
    "mn": "{0}-ээс сүүлийн 9-ийг харуулж байна"
  },
  "mbf71b36969f2": {
    "ja": "{0} {1}獲得",
    "zh-Hans": "获得 {0} {1}",
    "zh-Hant": "獲得 {0} {1}",
    "es": "{0} {1} obtenidos",
    "id": "Memperoleh {0} {1}",
    "vi": "Nhận được {0} {1}",
    "th": "ได้รับ {0} {1}",
    "pt": "{0} {1} ganhos",
    "fr": "{0} {1} obtenus",
    ru: "{0} {1} заработан",
    "mn": "{0} {1} авсан"
  },
  "ma2e490dda1bc": {
    "ja": "Passport画像を読み込めませんでした。",
    "zh-Hans": "无法加载 Passport 图片。",
    "zh-Hant": "無法載入 Passport 圖片。",
    "es": "No se pudo cargar la imagen del Passport.",
    "id": "Gambar Passport tidak dapat dimuat.",
    "vi": "Không thể tải ảnh Passport.",
    "th": "โหลดรูป Passport ไม่ได้",
    "pt": "Não foi possível carregar a imagem do Passport.",
    "fr": "Impossible de charger l’image du Passport.",
    ru: "Не удалось загрузить изображение Passport.",
    "mn": "Passport-ын зургийг ачаалж чадсангүй."
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__passport__ui__passport-stamp-artwork") : messagesSource;
