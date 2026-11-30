import type { AppLocale } from "@/i18n/locales";

/**
 * 덕질 가이드에서 단위 글자(`{0}P`)만 바꿔서는 맞지 않는 문장의 마일리지판(DOC-1pam0-MILEAGE-WORDING).
 * 개발 데이터 환경에서만 쓴다. 운영 표기 전환은 약관 문구와 함께 따로 정한다.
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
} as const satisfies Record<string, Wording>;

export type GuideMileageKey = keyof typeof guideMileageWording;

export function guideMileageTemplate(locale: AppLocale, key: GuideMileageKey) {
  return guideMileageWording[key][locale === "mn" ? "en" : locale];
}
