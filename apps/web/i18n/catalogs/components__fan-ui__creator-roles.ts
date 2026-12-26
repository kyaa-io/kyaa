import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m61fa7982f0ed": {
    "ja": "カテゴリで探す",
    "zh-Hans": "按类别浏览",
    "zh-Hant": "按類別瀏覽",
    "es": "Explorar por categoría",
    "id": "Jelajahi berdasarkan kategori",
    "vi": "Duyệt theo danh mục",
    "th": "ดูตามหมวดหมู่",
    "pt": "Explorar por categoria",
    "fr": "Parcourir par catégorie",
    ru: "Просмотр по ролям",
    "mn": "Үүргээр үзэх"
  },
  "mc53f55277fa2": {
    "ja": "自分の推し",
    "zh-Hans": "我的最爱",
    "zh-Hant": "我的最愛",
    "es": "Mis favoritos",
    "id": "Favorit saya",
    "vi": "Nghệ sĩ yêu thích",
    "th": "คนโปรดของฉัน",
    "pt": "Meus favoritos",
    "fr": "Mes favoris",
    ru: "Мои любимые",
    "mn": "Миний дуртай хүмүүс"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("components__fan-ui__creator-roles") : messagesSource;
