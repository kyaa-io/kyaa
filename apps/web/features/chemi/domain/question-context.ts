import type { AppLocale } from "@/i18n/locales";

export const questionContext = {
  work: ["employee", "student", "job_seeker", "freelancer"],
  love: ["single", "interested", "partnered"],
} as const;
export type ContextTopic = keyof typeof questionContext;
export type ContextValue = (typeof questionContext)[ContextTopic][number];

export const contextLabels = {
  employee: { ko: "직장인", en: "Employed", "ja": "会社員", "zh-Hans": "在职", "zh-Hant": "在職", "es": "Con empleo", "id": "Bekerja", "vi": "Đang đi làm", "th": "ทำงานประจำ", "pt": "Com emprego", "fr": "En emploi", "ru": "Работаю", "mn": "Ажилтай" },
  student: { ko: "학생", en: "Student", "ja": "学生", "zh-Hans": "学生", "zh-Hant": "學生", "es": "Estudiante", "id": "Pelajar", "vi": "Học sinh, sinh viên", "th": "นักเรียนหรือนักศึกษา", "pt": "Estudante", "fr": "Études", "ru": "Учусь", "mn": "Сурагч, оюутан" },
  job_seeker: { ko: "취업 준비", en: "Looking for work", "ja": "求職中", "zh-Hans": "求职中", "zh-Hant": "求職中", "es": "Busco empleo", "id": "Mencari kerja", "vi": "Đang tìm việc", "th": "กำลังหางาน", "pt": "Em busca de emprego", "fr": "En recherche d’emploi", "ru": "Ищу работу", "mn": "Ажил хайж байгаа" },
  freelancer: { ko: "프리랜서", en: "Freelancer", "ja": "フリーランス", "zh-Hans": "自由职业", "zh-Hant": "自由工作者", "es": "Autónomo", "id": "Pekerja lepas", "vi": "Làm việc tự do", "th": "ทำงานอิสระ", "pt": "Autônomo", "fr": "Travail indépendant", "ru": "Фриланс", "mn": "Чөлөөт ажилтан" },
  single: { ko: "솔로", en: "Single", "ja": "独身", "zh-Hans": "单身", "zh-Hant": "單身", "es": "Sin pareja", "id": "Lajang", "vi": "Độc thân", "th": "โสด", "pt": "Sem relacionamento", "fr": "Célibat", "ru": "Без пары", "mn": "Ганц бие" },
  interested: { ko: "썸·짝사랑", en: "Interested in someone", "ja": "気になる人がいる", "zh-Hans": "有心仪的人", "zh-Hant": "有心儀的人", "es": "Me interesa alguien", "id": "Tertarik pada seseorang", "vi": "Đang thích một người", "th": "มีคนที่สนใจ", "pt": "Interesse em alguém", "fr": "Quelqu’un me plaît", "ru": "Мне кто-то нравится", "mn": "Таалагддаг хүнтэй" },
  partnered: { ko: "연애 중", en: "In a relationship", "ja": "交際中", "zh-Hans": "恋爱中", "zh-Hant": "交往中", "es": "En pareja", "id": "Berpasangan", "vi": "Đang yêu", "th": "กำลังคบกัน", "pt": "Em um relacionamento", "fr": "En couple", "ru": "В отношениях", "mn": "Хосын харилцаатай" },
} satisfies Record<ContextValue, Record<AppLocale, string>>;

export const questionContextCopy = {
  "ko": {
    "work": "직업 형태 (선택)",
    "love": "연애 상태 (선택)",
    "skip": "말하지 않을래",
    "consent": "질문 풀이에만 사용하도록 저장하는 데 동의해요. MY에서 언제든 지울 수 있어요.",
    "cost": "질문 1개 사용",
    "remaining": "남은 질문 {count}개"
  },
  "en": {
    "work": "Work status (optional)",
    "love": "Relationship status (optional)",
    "skip": "Prefer not to say",
    "consent": "I agree to save this for question readings. I can delete it in MY.",
    "cost": "Uses 1 question",
    "remaining": "{count} questions left"
  },
  "ja": {
    "work": "就業状況（任意）",
    "love": "恋愛状況（任意）",
    "skip": "答えない",
    "consent": "質問の鑑定にのみ使うための保存に同意します。MYでいつでも削除できます。",
    "cost": "質問を1回分使います",
    "remaining": "残りの質問 {count}回"
  },
  "zh-Hans": {
    "work": "工作状态（选填）",
    "love": "恋爱状态（选填）",
    "skip": "不愿透露",
    "consent": "我同意保存此信息，仅用于问答解读。可随时在 MY 删除。",
    "cost": "使用1次提问",
    "remaining": "剩余提问 {count} 次"
  },
  "zh-Hant": {
    "work": "工作狀態（選填）",
    "love": "戀愛狀態（選填）",
    "skip": "不願透露",
    "consent": "我同意儲存此資訊，僅用於問答解讀。可隨時在 MY 刪除。",
    "cost": "使用1次提問",
    "remaining": "剩餘提問 {count} 次"
  },
  "es": {
    "work": "Situación laboral (opcional)",
    "love": "Situación sentimental (opcional)",
    "skip": "Prefiero no decirlo",
    "consent": "Acepto guardar este dato solo para las lecturas. Puedo borrarlo en MY.",
    "cost": "Usa 1 pregunta",
    "remaining": "Preguntas restantes: {count}"
  },
  "id": {
    "work": "Status pekerjaan (opsional)",
    "love": "Status hubungan (opsional)",
    "skip": "Tidak ingin menjawab",
    "consent": "Saya setuju menyimpan informasi ini hanya untuk pembacaan. Saya bisa menghapusnya di MY.",
    "cost": "Memakai 1 pertanyaan",
    "remaining": "Sisa pertanyaan: {count}"
  },
  "vi": {
    "work": "Tình trạng công việc (không bắt buộc)",
    "love": "Tình trạng tình cảm (không bắt buộc)",
    "skip": "Không muốn trả lời",
    "consent": "Tôi đồng ý lưu thông tin này chỉ để giải đáp câu hỏi. Tôi có thể xóa trong MY.",
    "cost": "Dùng 1 lượt hỏi",
    "remaining": "Còn {count} lượt hỏi"
  },
  "th": {
    "work": "สถานะการทำงาน (ไม่บังคับ)",
    "love": "สถานะความสัมพันธ์ (ไม่บังคับ)",
    "skip": "ไม่ขอตอบ",
    "consent": "ฉันยินยอมให้บันทึกข้อมูลนี้เพื่อใช้ในการอ่านคำทำนายเท่านั้น และลบได้ใน MY",
    "cost": "ใช้คำถาม 1 ครั้ง",
    "remaining": "เหลือคำถาม {count} ครั้ง"
  },
  "pt": {
    "work": "Situação profissional (opcional)",
    "love": "Situação amorosa (opcional)",
    "skip": "Prefiro não dizer",
    "consent": "Concordo em salvar este dado só para as leituras. Posso apagá-lo em MY.",
    "cost": "Usa 1 pergunta",
    "remaining": "Perguntas restantes: {count}"
  },
  "fr": {
    "work": "Situation professionnelle (facultatif)",
    "love": "Situation amoureuse (facultatif)",
    "skip": "Je préfère ne pas répondre",
    "consent": "J’accepte d’enregistrer cette information uniquement pour les lectures. Je peux la supprimer dans MY.",
    "cost": "Utilise 1 question",
    "remaining": "Questions restantes : {count}"
  },
  "ru": {
    "work": "Занятость (необязательно)",
    "love": "Отношения (необязательно)",
    "skip": "Не хочу отвечать",
    "consent": "Я согласен сохранить эти сведения только для толкования вопросов. Их можно удалить в MY.",
    "cost": "Используется 1 вопрос",
    "remaining": "Осталось вопросов: {count}"
  },
  "mn": {
    "work": "Ажил эрхлэлт (заавал биш)",
    "love": "Харилцааны төлөв (заавал биш)",
    "skip": "Хариулахгүй",
    "consent": "Энэ мэдээллийг зөвхөн асуултын тайлалд ашиглахаар хадгалахыг зөвшөөрч байна. MY хэсгээс устгаж болно.",
    "cost": "1 асуулт ашиглана",
    "remaining": "Үлдсэн асуулт: {count}"
  }
} satisfies Record<AppLocale, Record<ContextTopic | "skip" | "consent" | "cost" | "remaining", string>>;
