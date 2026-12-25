import type { AppLocale } from "@/i18n/locales";
const copy: Record<AppLocale, readonly string[]> = {
  "ko": [
    "팬 등급 안내",
    "등급 체계를 알아볼까요?",
    "보러 가기",
    "닫기",
    "등급 체계",
    "획득 조건",
    "도장 칸"
  ],
  mn: [
    "Фэн зэрэглэлийн гарын авлага",
    "Зэрэглэлийн тогтолцоотой танилцах уу?",
    "Гарын авлага үзэх",
    "Хаах",
    "Зэрэглэлийн тогтолцоо",
    "Авах нөхцөл",
    "Тамганы нүд"
  ],
  "en": [
    "Fan tier guide",
    "Explore the tier system?",
    "View guide",
    "Close",
    "Tier system",
    "Requirements",
    "Stamp slots"
  ],
  "ja": [
    "ファンランクガイド",
    "ランク制度を見てみませんか？",
    "見に行く",
    "閉じる",
    "ランク制度",
    "獲得条件",
    "スタンプ枠"
  ],
  "zh-Hans": [
    "粉丝等级指南",
    "了解等级体系？",
    "查看指南",
    "关闭",
    "等级体系",
    "获取条件",
    "印章格"
  ],
  "zh-Hant": [
    "粉絲等級指南",
    "了解等級體系？",
    "查看指南",
    "關閉",
    "等級體系",
    "獲取條件",
    "印章格"
  ],
  "es": [
    "Guía de niveles de fan",
    "¿Conoces los niveles?",
    "Ver guía",
    "Cerrar",
    "Niveles",
    "Requisitos",
    "Casillas de sellos"
  ],
  "id": [
    "Panduan tingkat penggemar",
    "Kenali sistem tingkat?",
    "Lihat panduan",
    "Tutup",
    "Sistem tingkat",
    "Syarat",
    "Slot stempel"
  ],
  "vi": [
    "Hướng dẫn cấp người hâm mộ",
    "Tìm hiểu hệ thống cấp?",
    "Xem hướng dẫn",
    "Đóng",
    "Hệ thống cấp",
    "Điều kiện",
    "Ô dấu"
  ],
  "th": [
    "คู่มือระดับแฟน",
    "มารู้จักระบบระดับกันไหม?",
    "ดูคู่มือ",
    "ปิด",
    "ระบบระดับ",
    "เงื่อนไข",
    "ช่องตราประทับ"
  ],
  "pt": [
    "Guia de níveis de fã",
    "Conhecer os níveis?",
    "Ver guia",
    "Fechar",
    "Sistema de níveis",
    "Requisitos",
    "Espaços de selos"
  ],
  "fr": [
    "Guide des niveaux de fan",
    "Découvrir les niveaux ?",
    "Voir le guide",
    "Fermer",
    "Niveaux",
    "Conditions",
    "Cases de tampons"
  ],
  "ru": [
    "Уровни поклонника",
    "Узнать о системе уровней?",
    "Открыть",
    "Закрыть",
    "Система уровней",
    "Условия",
    "Ячейки штампов"
  ]
};
const rules: Record<AppLocale, readonly string[]> = {
  "ko": [
    "처음 시작하는 등급",
    "새 등급 획득 기준",
    "이전에 달성한 큰 등급은 유지돼요. 같은 등급 안의 숫자는 현재 활동 기록에 따라 정해져요."
  ],
  mn: [
    "Эхний зэрэглэл",
    "Шинэ зэрэглэлийн нөхцөл",
    "Өмнө хүрсэн том зэрэглэл хэвээр үлдэнэ. Зэрэглэл доторх тоо одоогийн үйл ажиллагааны бүртгэлээр тодорхойлогдоно."
  ],
  "en": [
    "Starting tier",
    "Requirements for a new tier",
    "Previously attained major tiers are retained. The number within a tier follows your current activity record."
  ],
  "ja": [
    "最初のランク",
    "新しいランクの獲得条件",
    "達成済みの大区分ランクは維持されます。ランク内の数字は現在の活動記録で決まります。"
  ],
  "zh-Hans": [
    "初始等级",
    "新等级获取条件",
    "保留已达到的大等级。等级内的数字根据当前活动记录确定。"
  ],
  "zh-Hant": [
    "初始等級",
    "新等級獲取條件",
    "保留已達到的大等級。等級內的數字根據目前活動紀錄決定。"
  ],
  "es": [
    "Nivel inicial",
    "Requisitos para un nuevo nivel",
    "Se conserva el nivel principal alcanzado. El número dentro del nivel depende de tu actividad actual."
  ],
  "id": [
    "Tingkat awal",
    "Syarat tingkat baru",
    "Tingkat utama yang telah dicapai tetap dipertahankan. Angka dalam tingkat mengikuti catatan aktivitas saat ini."
  ],
  "vi": [
    "Cấp ban đầu",
    "Điều kiện đạt cấp mới",
    "Cấp chính đã đạt được giữ nguyên. Số trong cấp dựa trên hoạt động hiện tại."
  ],
  "th": [
    "ระดับเริ่มต้น",
    "เงื่อนไขรับระดับใหม่",
    "ระดับหลักที่เคยทำได้จะคงอยู่ ตัวเลขภายในระดับขึ้นอยู่กับบันทึกกิจกรรมปัจจุบัน"
  ],
  "pt": [
    "Nível inicial",
    "Requisitos para novo nível",
    "O nível principal alcançado é mantido. O número dentro do nível segue a atividade atual."
  ],
  "fr": [
    "Niveau initial",
    "Conditions d’un nouveau niveau",
    "Le niveau principal atteint est conservé. Le numéro dans le niveau suit votre activité actuelle."
  ],
  "ru": [
    "Начальный уровень",
    "Условия нового уровня",
    "Достигнутый основной уровень сохраняется. Номер внутри уровня определяется текущей активностью."
  ]
};
/** Policy 4 (cumulative stamps): the stamp label of a requirement and the rule under the picture. */
const stampCopy: Record<AppLocale, readonly [string, string]> = {
  ko: ["누적 스탬프", "크리에이터마다 모은 스탬프로 등급이 정해져요. 골드부터는 패스포트 첫 쪽의 스탬프 9종을 모두 모아야 해요. 기준이 바뀌기 전에 받은 등급은 그대로예요."],
  mn: ["Нийт тамга", "Бүтээгч бүртэй таны зэрэглэл цуглуулсан тамгаас хамаарна. Алтнаас дээш зэрэглэлд Passport-ын эхний хуудасны 9 төрлийн тамга бүгд шаардлагатай. Өөрчлөлтийн өмнө авсан зэрэглэл хэвээр үлдэнэ."],
  en: ["Total stamps", "Your tier with each creator follows the stamps you collected. Gold and above also need all 9 stamp kinds on the first passport page. Tiers you held before the change stay."],
  ja: ["累計スタンプ", "ランクはクリエイターごとに集めたスタンプで決まります。ゴールド以上はパスポート1ページ目の9種類のスタンプがすべて必要です。基準が変わる前に得たランクはそのままです。"],
  "zh-Hans": ["累计印章", "等级按你在每位创作者处累计的印章决定。黄金及以上还需集齐护照第一页的9种印章。规则变更前获得的等级保持不变。"],
  "zh-Hant": ["累計印章", "等級依你在每位創作者處累計的印章決定。黃金以上還需集齊護照第一頁的9種印章。規則變更前取得的等級維持不變。"],
  es: ["Sellos totales", "Tu nivel con cada creador depende de los sellos que reúnes. Desde Oro necesitas además los 9 tipos de sello de la primera página del pasaporte. Los niveles que ya tenías se mantienen."],
  id: ["Total stempel", "Tingkatmu pada tiap kreator ditentukan oleh stempel yang kamu kumpulkan. Mulai Gold, kamu juga perlu 9 jenis stempel di halaman pertama paspor. Tingkat sebelum perubahan tetap berlaku."],
  vi: ["Tổng con dấu", "Cấp của bạn với mỗi nhà sáng tạo tính theo số con dấu đã sưu tầm. Từ Vàng, bạn cần thêm đủ 9 loại dấu ở trang đầu hộ chiếu. Cấp có trước khi đổi quy định được giữ nguyên."],
  th: ["แสตมป์สะสม", "ระดับของคุณกับครีเอเตอร์แต่ละคนคิดจากแสตมป์ที่สะสม ตั้งแต่โกลด์ขึ้นไปต้องมีแสตมป์ครบ 9 ชนิดในหน้าแรกของพาสปอร์ต ระดับที่ได้ก่อนเปลี่ยนเกณฑ์ยังคงเดิม"],
  pt: ["Selos no total", "Seu nível com cada criador depende dos selos que você reúne. A partir do Ouro, são necessários também os 9 tipos de selo da primeira página do passaporte. Os níveis anteriores à mudança são mantidos."],
  fr: ["Tampons cumulés", "Votre niveau auprès de chaque créateur dépend des tampons réunis. À partir d’Or, il faut aussi les 9 types de tampons de la première page du passeport. Les niveaux obtenus avant le changement sont conservés."],
  ru: ["Всего штампов", "Уровень у каждого автора зависит от собранных штампов. Начиная с золотого, нужны также все 9 видов штампов с первой страницы паспорта. Уровни, полученные до изменения, сохраняются."],
};
export const tierGuideCopy = (locale: AppLocale) => { const [totalStamps, stampRule] = stampCopy[locale]; const [title, prompt, view, close, system, requirements, stamps] = copy[locale]; const [initial, attainment, rule] = rules[locale]; const minimum = (unit: string, n: number | string) => ({
ko: `${unit} ${n}개 이상`, mn: `${unit}: ${n} ба түүнээс дээш`, en: `${unit}: ${n} or more`, ja: `${unit} ${n}個以上`,
"zh-Hans": `${unit}至少 ${n}`, "zh-Hant": `${unit}至少 ${n}`, es: `${unit}: ${n} o más`,
id: `${unit}: minimal ${n}`, vi: `${unit}: từ ${n}`, th: `${unit}: อย่างน้อย ${n}`,
pt: `${unit}: ${n} ou mais`, fr: `${unit} : ${n} minimum`, ru: `${unit}: от ${n}`
})[locale]; return {title, prompt, view, close, system, requirements, stamps, initial, attainment, rule, minimum, totalStamps, stampRule}; };
