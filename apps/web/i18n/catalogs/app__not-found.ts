import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m1e9d04c47536": {
    "ja": "このページが見つかりません。",
    "zh-Hans": "找不到此页面。",
    "zh-Hant": "找不到此頁面。",
    "es": "No encontramos esta página.",
    "id": "Kami tidak dapat menemukan halaman ini.",
    "vi": "Không tìm thấy trang này.",
    "th": "ไม่พบหน้านี้",
    "pt": "Não foi possível encontrar esta página.",
    "fr": "Cette page est introuvable.",
    ru: "Мы не смогли найти эту страницу.",
    "mn": "Энэ хуудас олдсонгүй."
  },
  "m585d6e37ac74": {
    "ja": "アドレスを確認するか、ホームに戻ってください。",
    "zh-Hans": "请检查地址或返回首页。",
    "zh-Hant": "請檢查地址或返回首頁。",
    "es": "Comprueba la dirección o vuelve al inicio.",
    "id": "Periksa alamat atau kembali ke beranda.",
    "vi": "Kiểm tra địa chỉ hoặc về trang chủ.",
    "th": "ตรวจสอบที่อยู่หรือกลับไปที่หน้าแรก",
    "pt": "Confira o endereço ou volte para a página inicial.",
    "fr": "Vérifiez l’adresse ou revenez à la page d’accueil.",
    ru: "Проверьте адрес или вернитесь на главную страницу.",
    "mn": "Хаягаа шалгах эсвэл нүүр хуудас руу буцна уу."
  },
  "m8908f60f4cc3": {
    "ja": "ホームへ",
    "zh-Hans": "返回首页",
    "zh-Hant": "返回首頁",
    "es": "Ir al inicio",
    "id": "Ke beranda",
    "vi": "Về trang chủ",
    "th": "ไปหน้าแรก",
    "pt": "Ir para o início",
    "fr": "Retour à l’accueil",
    ru: "Иди домой",
    "mn": "Нүүр хуудас руу"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("app__not-found") : messagesSource;
