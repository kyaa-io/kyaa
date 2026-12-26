import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m4f111c5fca8e": {
    "ja": "著名人のファンページに戻る",
    "zh-Hans": "返回艺人粉丝页面",
    "zh-Hant": "返回藝人粉絲頁面",
    "es": "Volver a la página del artista",
    "id": "Kembali ke halaman artis",
    "vi": "Quay lại trang nghệ sĩ",
    "th": "กลับไปที่หน้าแฟนของคนดัง",
    "pt": "Voltar para a página de fãs da celebridade",
    "fr": "Retour à la page de fans de la célébrité",
    ru: "Вернуться на страницу поклонников знаменитостей",
    "mn": "Алдартны фэн хуудас руу буцах"
  },
  "mc51097f53111": {
    "ja": "最新のお知らせ",
    "zh-Hans": "最新公告",
    "zh-Hant": "最新公告",
    "es": "Avisos recientes",
    "id": "Pengumuman terbaru",
    "vi": "Thông báo gần đây",
    "th": "ประกาศล่าสุด",
    "pt": "Avisos recentes",
    "fr": "Avis récents",
    ru: "Последние объявления",
    "mn": "Сүүлийн мэдэгдэл"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("app__c___slug___notices___noticeSlug___page") : messagesSource;
