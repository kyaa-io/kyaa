import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m178a185dcf7b": {
    "ja": "ファンが100人になるとFan Scoreランキングが公開されます。",
    "zh-Hans": "粉丝达到100人时开放Fan Score排行榜。",
    "zh-Hant": "粉絲達到100人時開放Fan Score排行榜。",
    "es": "La clasificación de Fan Score se abre al llegar a 100 fans.",
    "id": "Peringkat Fan Score dibuka saat ada 100 penggemar.",
    "vi": "Bảng xếp hạng Fan Score mở khi có 100 fan.",
    "th": "อันดับ Fan Score จะเปิดเมื่อมีแฟนครบ 100 คน",
    "pt": "O ranking de Fan Score abre ao chegar a 100 fãs.",
    "fr": "Le classement Fan Score ouvre à partir de 100 fans.",
    ru: "В таблице лидеров Fan Score отметка в 100 фанатов начинает отметку.",
    "mn": "Фэн оноо эрэмбэ 100 фэнтэй болоход нээгдэнэ."
  },
  "m019211255592": {
    "ja": "{0} / 100人",
    "zh-Hans": "{0} / 100位粉丝",
    "zh-Hant": "{0} / 100位粉絲",
    "es": "{0} / 100 fans",
    "id": "{0} / 100 penggemar",
    "vi": "{0} / 100 fan",
    "th": "แฟน {0} / 100 คน",
    "pt": "{0} / 100 fãs",
    "fr": "{0} / 100 fans",
    ru: "{0} / 100 поклонников",
    "mn": "{0} / 100 фэн"
  },
  "mc0a4ccdf090d": {
    "ja": "ファン活動ランキング",
    "zh-Hans": "粉丝活动排名",
    "zh-Hant": "粉絲活動排名",
    "es": "Tu actividad como fan, en la clasificación",
    "id": "Peringkat aktivitas penggemarmu",
    "vi": "Xếp hạng hoạt động fan của bạn",
    "th": "อันดับกิจกรรมแฟนของคุณ",
    "pt": "Suas atividades de fã no ranking",
    "fr": "Votre activité de fan au classement",
    ru: "Ваша активность среди фанатов, в рейтинге",
    "mn": "Таны фэн идэвхийн эрэмбэ"
  },
  "m0c416452a30e": {
    "ja": "自分の順位",
    "zh-Hans": "我的排名",
    "zh-Hant": "我的排名",
    "es": "Mi posición",
    "id": "Peringkatku",
    "vi": "Thứ hạng của tôi",
    "th": "อันดับของฉัน",
    "pt": "Minha posição",
    "fr": "Mon rang",
    ru: "Мой ранг",
    "mn": "Миний байр"
  },
  "m5a9d59babd7a": {
    "ja": " pt",
    "zh-Hans": " 分",
    "zh-Hant": " 分",
    "es": " pts",
    "id": " poin",
    "vi": " điểm",
    "th": " คะแนน",
    "pt": " pts",
    "fr": " pts",
    ru: " баллы",
    "mn": " оноо"
  },
  "me3c0cbcd4819": {
    "ja": "上位100人のファン",
    "zh-Hans": "前100名粉丝",
    "zh-Hant": "前100名粉絲",
    "es": "Los 100 mejores fans",
    "id": "100 penggemar teratas",
    "vi": "100 fan đứng đầu",
    "th": "แฟน 100 อันดับแรก",
    "pt": "Os 100 melhores fãs",
    "fr": "Les 100 premiers fans",
    ru: "Топ-100 фанатов",
    "mn": "Шилдэг 100 фэн"
  },
  "m571a4229f7f8": {
    "ja": "順位",
    "zh-Hans": "排名",
    "zh-Hant": "排名",
    "es": "Posición",
    "id": "Peringkat",
    "vi": "Thứ hạng",
    "th": "อันดับ",
    "pt": "Posição",
    "fr": "Rang",
    ru: "Классифицировать",
    "mn": "Байр"
  },
  "m9d49652f660e": {
    "ja": "ファン",
    "zh-Hans": "粉丝",
    "zh-Hant": "粉絲",
    "es": "Fan",
    "id": "Penggemar",
    "vi": "Fan",
    "th": "แฟน",
    "pt": "Fã",
    "fr": "Fan",
    ru: "Вентилятор",
    "mn": "Фэн"
  },
  "m6323df1ec8f1": {
    "ja": "Fan Score",
    "zh-Hans": "Fan Score",
    "zh-Hant": "Fan Score",
    "es": "Puntuación de fan",
    "id": "Skor Penggemar",
    "vi": "Điểm người hâm mộ",
    "th": "Fan Score",
    "pt": "Fan Score",
    "fr": "Fan Score",
    ru: "Оценка фанатов",
    "mn": "Фэн оноо"
  },
  "m9f47b9144046": {
    "ja": "集計時点",
    "zh-Hans": "截至",
    "zh-Hant": "截至",
    "es": "Datos a fecha de",
    "id": "Per tanggal",
    "vi": "Tính đến",
    "th": "ข้อมูล ณ",
    "pt": "Atualizado em",
    "fr": "Au",
    ru: "По состоянию на",
    "mn": "Огноо:"
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__fanpage__ui__leaderboard-panel") : messagesSource;
