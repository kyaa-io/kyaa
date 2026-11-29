import type { AppLocale } from "@/i18n/locales";

/**
 * 덕질 가이드에서 단위 글자(`{0}P`)만 바꿔서는 맞지 않는 문장의 마일리지판(DOC-1pam0-MILEAGE-WORDING).
 * 개발 데이터 환경에서만 쓴다. 운영 표기 전환은 약관 문구와 함께 따로 정한다.
 * 찐팬은 하트가 아니라 1쪽 9칸을 모두 채운 스탬프 기준이다(11/25 결정).
 * mn은 영어를 그대로 쓴다.
 */
type Wording = Readonly<Record<Exclude<AppLocale, "mn">, string>>;

export const guideMileageWording = {
  dkgDkTableTitle: {
    ko: "덕질별 마일리지", en: "Miles by activity", ja: "活動別マイル", "zh-Hans": "各活动里程", "zh-Hant": "各活動里程",
    es: "Millas por actividad", id: "Mil per aktivitas", vi: "Dặm theo hoạt động", th: "ไมล์ตามกิจกรรม",
    pt: "Milhas por atividade", fr: "Miles par activité", ru: "Мили по активностям",
  },
  dkgFaqDkLimitQ: {
    ko: "같은 덕질을 여러 번 해도 마일리지가 쌓이나요?", en: "Do I earn miles every time I repeat an activity?",
    ja: "同じファン活動を何度もしてもマイルはたまりますか?", "zh-Hans": "重复同一项追星活动,里程会一直累积吗?", "zh-Hant": "重複同一項追星活動,里程會一直累積嗎?",
    es: "¿Se acumulan millas si repito la misma actividad?", id: "Apakah mil terus bertambah jika aku mengulang aktivitas yang sama?",
    vi: "Làm lại cùng một hoạt động thì số dặm có tiếp tục cộng dồn không?", th: "ถ้าทำกิจกรรมเดิมซ้ำ ไมล์จะสะสมต่อไหม",
    pt: "As milhas continuam acumulando se eu repetir a mesma atividade?", fr: "Les miles continuent-ils de s'accumuler si je répète la même activité ?",
    ru: "Копятся ли мили, если повторять одно и то же занятие?",
  },
  dkgFaqDkLimitA: {
    ko: "하루 한도가 있는 덕질은 한도까지만 쌓여요. 한도는 위 마일리지 표에 있어요.", en: "Only up to the activity's daily limit. The limits are in the miles table above.",
    ja: "1日の上限があるファン活動は、上限までたまります。上限は上のマイル表にあります。", "zh-Hans": "有每日上限的活动,累积到上限为止。上限见上面的里程表。", "zh-Hant": "有每日上限的活動,累積到上限為止。上限請見上方的里程表。",
    es: "Las actividades con límite diario acumulan hasta ese límite. Lo verás en la tabla de millas de arriba.", id: "Aktivitas dengan batas harian berhenti bertambah di batas itu. Batasnya ada di tabel mil di atas.",
    vi: "Hoạt động có giới hạn mỗi ngày chỉ cộng đến mức đó. Giới hạn có trong bảng số dặm ở trên.", th: "กิจกรรมที่มีขีดจำกัดต่อวันจะสะสมได้ถึงขีดจำกัดนั้น ดูขีดจำกัดได้ในตารางไมล์ด้านบน",
    pt: "Atividades com limite diário acumulam até esse limite. Ele aparece na tabela de milhas acima.", fr: "Les activités à limite quotidienne s'accumulent jusqu'à cette limite, indiquée dans le tableau des miles ci-dessus.",
    ru: "Занятия с дневным лимитом приносят мили до этого лимита. Он указан в таблице миль выше.",
  },
  dkgDkCloseTitle: {
    ko: "덕질 {0}가지로 마일리지를 모아요", en: "Earn miles from {0} fan activities", ja: "ファン活動{0}種類でマイルをためます",
    "zh-Hans": "靠{0}种追星活动攒里程", "zh-Hant": "靠{0}種追星活動累積里程", es: "Suma millas con {0} actividades de fan",
    id: "Kumpulkan mil dari {0} aktivitas fan", vi: "Tích dặm từ {0} hoạt động của fan", th: "สะสมไมล์จากกิจกรรมของแฟน {0} แบบ",
    pt: "Acumule milhas com {0} atividades de fã", fr: "Cumulez des miles avec {0} activités de fan", ru: "Копите мили за {0} видов занятий фаната",
  },
  dkgMbLead: {
    ko: "팬페이지에서 덕질할 때마다 미션북 칸에 도장이 찍혀요. {0}칸을 다 채우면 찐팬이 돼요.",
    en: "Every fan activity on a fan page stamps a slot in your mission book. Fill all {0} slots to become a true fan.",
    ja: "ファンページで推し活をするたびにミッションブックのマスにスタンプが押されます。{0}マスすべて埋めると真のファンになれます。",
    "zh-Hans": "每次在粉丝页追星,任务册的格子就会盖上印章。集满{0}格就成为铁杆粉丝。", "zh-Hant": "每次在粉絲頁追星,任務冊的格子就會蓋上印章。集滿{0}格就成為鐵桿粉絲。",
    es: "Cada actividad de fan en una página de fans sella una casilla de tu libro de misiones. Llena las {0} casillas y serás verdadero fan.",
    id: "Setiap aktivitas fan di halaman fan memberi stempel pada satu kotak buku misi. Isi semua {0} kotak untuk menjadi fan sejati.",
    vi: "Mỗi hoạt động fan trên trang fan sẽ đóng dấu một ô trong sổ nhiệm vụ. Điền đủ {0} ô để trở thành fan thực thụ.",
    th: "ทุกกิจกรรมแฟนในหน้าแฟนจะประทับตราลงช่องในสมุดภารกิจ เติมครบ {0} ช่องก็เป็นแฟนตัวจริง",
    pt: "Cada atividade de fã em uma página de fãs carimba uma casa do seu livro de missões. Preencha as {0} casas para ser fã de verdade.",
    fr: "Chaque activité de fan sur une page de fans tamponne une case de votre carnet de missions. Remplissez les {0} cases pour devenir vrai fan.",
    ru: "Каждое действие фаната на фан-странице ставит штамп в ячейку книги миссий. Заполните все {0} ячеек, и вы настоящий фанат.",
  },
  dkgMbHeart: {
    ko: "찐팬 스탬프", en: "True-fan stamp", ja: "真のファンのスタンプ", "zh-Hans": "铁杆粉丝印章", "zh-Hant": "鐵桿粉絲印章",
    es: "Sello de verdadero fan", id: "Stempel fan sejati", vi: "Con dấu fan thực thụ", th: "ตราประทับแฟนตัวจริง",
    pt: "Carimbo de fã de verdade", fr: "Tampon de vrai fan", ru: "Штамп настоящего фаната",
  },
  dkgMbHeartDesc: {
    ko: "{0}칸을 모두 채우면 받아요. 이 스탬프가 있으면 찐팬이에요.", en: "You get it when all {0} slots are filled. With this stamp, you're a true fan.",
    ja: "{0}マスすべて埋めるともらえます。このスタンプがあれば真のファンです。", "zh-Hans": "集满{0}格即可获得。拥有这枚印章就是铁杆粉丝。", "zh-Hant": "集滿{0}格即可獲得。擁有這枚印章就是鐵桿粉絲。",
    es: "Se consigue al llenar las {0} casillas. Con este sello eres verdadero fan.", id: "Didapat setelah semua {0} kotak terisi. Dengan stempel ini, kamu fan sejati.",
    vi: "Nhận khi điền đủ {0} ô. Có con dấu này là fan thực thụ.", th: "ได้เมื่อเติมครบ {0} ช่อง มีตราประทับนี้คือแฟนตัวจริง",
    pt: "Você ganha ao preencher as {0} casas. Com este carimbo, você é fã de verdade.", fr: "S'obtient en remplissant les {0} cases. Avec ce tampon, vous êtes un vrai fan.",
    ru: "Дается за заполнение всех {0} ячеек. С этим штампом вы настоящий фанат.",
  },
} as const satisfies Record<string, Wording>;

export type GuideMileageKey = keyof typeof guideMileageWording;

export function guideMileageTemplate(locale: AppLocale, key: GuideMileageKey) {
  return guideMileageWording[key][locale === "mn" ? "en" : locale];
}
