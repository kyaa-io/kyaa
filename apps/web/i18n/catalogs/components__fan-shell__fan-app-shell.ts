import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m0f4f77a0db44": {
    "ja": "お気に入り",
    "zh-Hans": "最爱",
    "zh-Hant": "最愛",
    "es": "FAVORITOS",
    "id": "FAVORIT",
    "vi": "YÊU THÍCH",
    "th": "คนโปรด",
    "pt": "FAVORITOS",
    "fr": "FAVORIS",
    ru: "ИЗБРАННОЕ",
    "mn": "ДУРТАЙ ХҮМҮҮС"
  },
  "m8082d5c40271": {
    "ja": "ホーム",
    "zh-Hans": "首页",
    "zh-Hant": "首頁",
    "es": "Inicio",
    "id": "Beranda",
    "vi": "Trang chủ",
    "th": "หน้าแรก",
    "pt": "Início",
    "fr": "Accueil",
    ru: "Главная",
    "mn": "Нүүр"
  },
  "m7a1e6f7131e7": {
    "ja": "お気に入り",
    "zh-Hans": "最爱",
    "zh-Hant": "最愛",
    "es": "Favoritos",
    "id": "Favorit",
    "vi": "Yêu thích",
    "th": "คนโปรด",
    "pt": "Favoritos",
    "fr": "Favoris",
    ru: "Избранное",
    "mn": "Дуртай хүмүүс"
  },
  "m84a200a175f6": {
    "ja": "kyaaホーム",
    "zh-Hans": "kyaa首页",
    "zh-Hant": "kyaa首頁",
    "es": "Inicio de kyaa",
    "id": "Beranda kyaa",
    "vi": "Trang chủ kyaa",
    "th": "หน้าแรก kyaa",
    "pt": "Início do kyaa",
    "fr": "Accueil kyaa",
    ru: "kyaa дом",
    "mn": "kyaa нүүр"
  },
  "m5cfebe367665": {
    "ja": "メインナビゲーション",
    "zh-Hans": "主导航",
    "zh-Hant": "主導航",
    "es": "Navegación principal",
    "id": "Navigasi utama",
    "vi": "Điều hướng chính",
    "th": "การนำทางหลัก",
    "pt": "Navegação principal",
    "fr": "Navigation principale",
    ru: "Основная навигация",
    "mn": "Үндсэн навигаци"
  },
  "ma253a156003b": {
    "ja": "モバイルのメインナビゲーション",
    "zh-Hans": "移动端主导航",
    "zh-Hant": "移動端主導航",
    "es": "Navegación principal para móviles",
    "id": "Navigasi utama seluler",
    "vi": "Điều hướng chính trên thiết bị di động",
    "th": "การนำทางหลักบนมือถือ",
    "pt": "Navegação principal móvel",
    "fr": "Navigation principale mobile",
    ru: "Основная навигация для мобильных устройств",
    "mn": "Гар утасны үндсэн навигаци"
  },
  "ma938d26ac3b9": {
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
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-shell__fan-app-shell") : messagesSource;
