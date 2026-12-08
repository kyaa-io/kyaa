import { formatMileage } from "@/i18n/format-mileage";
import { parseAppLocale, type AppLocale } from "@/i18n/locales";

const keys = [
  "title", "kind", "sections", "free", "reward", "stampOnly", "start", "ready", "resumeTitle", "resumeGo",
  "stopLabel", "stopTitle", "stopLogin", "stopAgain", "card", "watch", "kicker", "cleared", "failTitle",
  "stampName", "gold", "stars", "cards", "again", "againLeft", "extra", "rankWeek", "rankAll", "rankAllTitle",
  "fanTitle", "runThis", "stampKind", "open", "mapLabel",
] as const;
export type CourseCopy = Record<(typeof keys)[number], string>;

const table: Record<AppLocale, readonly string[]> = {
  ko: ["안동 편", "콘텐츠 맵", "{n}구간", "오늘 무료 {n}판", "첫 완주하면 도장과 {m} · D-{d}", "첫 완주하면 도장 · D-{d}", "달리기 시작",
    "{title} 출발 준비", "여기서 이어 달려요", "이어 달리기", "{n}구간 완료", "로그인하면 여기서 이어 달려요", "로그인하고 이어 달리기", "처음부터 체험하기",
    "장면 카드", "영상에서 보기", "첫 클리어", "{title} 완주", "{n}구간에서 멈췄어요", "{title} 도장", "금테 도장", "별 {n} / 3", "장면 카드 {n} / 5",
    "다시 달리기", "다시 달리기 · 남은 판 {n}", "{cost}로 1판 더", "이번 주", "전체", "전체 랭킹", "최애 런 · {title}", "이 영상 달리기", "콘텐츠 맵 도장", "맵 열기", "콘텐츠 맵"],
  en: ["Andong Trip", "Content map", "{n} sections", "{n} free runs today", "Clear it first for a stamp and {m} · D-{d}", "Clear it first for a stamp · D-{d}", "Start running",
    "{title}: get ready", "Pick up right here", "Continue running", "Section {n} done", "Sign in to keep running from here", "Sign in and continue", "Try again from the start",
    "Scene card", "Watch in the video", "First clear", "{title} cleared", "Stopped in section {n}", "{title} stamp", "Gold-rim stamp", "{n} / 3 stars", "Scene cards {n} / 5",
    "Run again", "Run again · {n} left", "1 more run for {cost}", "This week", "All time", "All-time ranking", "Favorite Run · {title}", "Run this video", "Content map stamp", "Open map", "Content map"],
  ja: ["安東編", "コンテンツマップ", "{n}区間", "今日の無料{n}回", "初完走でスタンプと{m} · D-{d}", "初完走でスタンプ · D-{d}", "走り始める",
    "{title} 出発準備", "ここから続きを走ります", "続きを走る", "{n}区間クリア", "ログインするとここから続きを走れます", "ログインして続きを走る", "最初から体験する",
    "シーンカード", "動画で見る", "初クリア", "{title} 完走", "{n}区間で止まりました", "{title}スタンプ", "金縁スタンプ", "星 {n} / 3", "シーンカード {n} / 5",
    "もう一度走る", "もう一度走る · 残り{n}回", "{cost}でもう1回", "今週", "全体", "全体ランキング", "推しラン · {title}", "この動画を走る", "コンテンツマップのスタンプ", "マップを開く", "コンテンツマップ"],
  "zh-Hans": ["安东篇", "内容地图", "{n}个区间", "今天免费{n}次", "首次通关可得印章和{m} · D-{d}", "首次通关可得印章 · D-{d}", "开始跑",
    "{title} 准备出发", "从这里继续跑", "继续跑", "第{n}区间完成", "登录后从这里继续跑", "登录并继续跑", "从头体验",
    "场景卡", "在视频中查看", "首次通关", "{title} 通关", "在第{n}区间停下了", "{title}印章", "金边印章", "星 {n} / 3", "场景卡 {n} / 5",
    "再跑一次", "再跑一次 · 剩余{n}次", "花{cost}再跑1次", "本周", "全部", "总排行", "本命跑酷 · {title}", "跑这个视频", "内容地图印章", "打开地图", "内容地图"],
  "zh-Hant": ["安東篇", "內容地圖", "{n}個區間", "今天免費{n}次", "首次通關可得印章和{m} · D-{d}", "首次通關可得印章 · D-{d}", "開始跑",
    "{title} 準備出發", "從這裡繼續跑", "繼續跑", "第{n}區間完成", "登入後從這裡繼續跑", "登入並繼續跑", "從頭體驗",
    "場景卡", "在影片中查看", "首次通關", "{title} 通關", "在第{n}區間停下了", "{title}印章", "金邊印章", "星 {n} / 3", "場景卡 {n} / 5",
    "再跑一次", "再跑一次 · 剩餘{n}次", "花{cost}再跑1次", "本週", "全部", "總排行", "本命跑酷 · {title}", "跑這支影片", "內容地圖印章", "開啟地圖", "內容地圖"],
  es: ["Viaje a Andong", "Mapa de contenido", "{n} tramos", "{n} partidas gratis hoy", "Complétalo primero y gana sello y {m} · D-{d}", "Complétalo primero y gana sello · D-{d}", "Empezar a correr",
    "{title}: prepárate", "Sigue desde aquí", "Seguir corriendo", "Tramo {n} completado", "Inicia sesión para seguir desde aquí", "Iniciar sesión y seguir", "Probar desde el principio",
    "Carta de escena", "Ver en el vídeo", "Primera vez", "{title} completado", "Te detuviste en el tramo {n}", "Sello de {title}", "Sello con borde dorado", "{n} / 3 estrellas", "Cartas de escena {n} / 5",
    "Correr de nuevo", "Correr de nuevo · quedan {n}", "1 partida más por {cost}", "Esta semana", "Total", "Ranking total", "Carrera favorita · {title}", "Correr este vídeo", "Sello de mapa de contenido", "Abrir mapa", "Mapa de contenido"],
  id: ["Perjalanan ke Andong", "Peta konten", "{n} bagian", "{n} lari gratis hari ini", "Selesaikan pertama untuk stempel dan {m} · D-{d}", "Selesaikan pertama untuk stempel · D-{d}", "Mulai berlari",
    "{title}: bersiap", "Lanjut dari sini", "Lanjut berlari", "Bagian {n} selesai", "Masuk untuk lanjut dari sini", "Masuk dan lanjutkan", "Coba dari awal",
    "Kartu adegan", "Lihat di video", "Selesai pertama", "{title} selesai", "Berhenti di bagian {n}", "Stempel {title}", "Stempel berbingkai emas", "Bintang {n} / 3", "Kartu adegan {n} / 5",
    "Lari lagi", "Lari lagi · sisa {n}", "1 lari lagi seharga {cost}", "Minggu ini", "Semua", "Peringkat keseluruhan", "Lari Favorit · {title}", "Lari video ini", "Stempel peta konten", "Buka peta", "Peta konten"],
  vi: ["Chuyến đi Andong", "Bản đồ nội dung", "{n} chặng", "Hôm nay miễn phí {n} lượt", "Hoàn thành đầu tiên để nhận dấu và {m} · D-{d}", "Hoàn thành đầu tiên để nhận dấu · D-{d}", "Bắt đầu chạy",
    "{title}: sẵn sàng", "Chạy tiếp từ đây", "Chạy tiếp", "Xong chặng {n}", "Đăng nhập để chạy tiếp từ đây", "Đăng nhập và chạy tiếp", "Thử lại từ đầu",
    "Thẻ cảnh", "Xem trong video", "Lần hoàn thành đầu", "{title} hoàn thành", "Dừng ở chặng {n}", "Dấu {title}", "Dấu viền vàng", "{n} / 3 sao", "Thẻ cảnh {n} / 5",
    "Chạy lại", "Chạy lại · còn {n} lượt", "Thêm 1 lượt với {cost}", "Tuần này", "Tất cả", "Bảng xếp hạng chung", "Chạy cùng idol · {title}", "Chạy video này", "Dấu bản đồ nội dung", "Mở bản đồ", "Bản đồ nội dung"],
  th: ["ทริปอันดง", "แผนที่คอนเทนต์", "{n} ช่วง", "วันนี้เล่นฟรี {n} รอบ", "วิ่งจบครั้งแรกรับตราและ {m} · D-{d}", "วิ่งจบครั้งแรกรับตรา · D-{d}", "เริ่มวิ่ง",
    "{title} เตรียมออกตัว", "วิ่งต่อจากตรงนี้", "วิ่งต่อ", "จบช่วงที่ {n}", "เข้าสู่ระบบเพื่อวิ่งต่อจากตรงนี้", "เข้าสู่ระบบและวิ่งต่อ", "ลองเล่นตั้งแต่ต้น",
    "การ์ดฉาก", "ดูในวิดีโอ", "จบครั้งแรก", "{title} จบแล้ว", "หยุดที่ช่วงที่ {n}", "ตรา {title}", "ตราขอบทอง", "ดาว {n} / 3", "การ์ดฉาก {n} / 5",
    "วิ่งอีกครั้ง", "วิ่งอีกครั้ง · เหลือ {n} รอบ", "เล่นอีก 1 รอบด้วย {cost}", "สัปดาห์นี้", "ทั้งหมด", "อันดับรวม", "วิ่งกับคนโปรด · {title}", "วิ่งวิดีโอนี้", "ตราแผนที่คอนเทนต์", "เปิดแผนที่", "แผนที่คอนเทนต์"],
  pt: ["Viagem a Andong", "Mapa de conteúdo", "{n} trechos", "{n} corridas grátis hoje", "Conclua primeiro para ganhar selo e {m} · D-{d}", "Conclua primeiro para ganhar selo · D-{d}", "Começar a correr",
    "{title}: prepare-se", "Continue daqui", "Continuar correndo", "Trecho {n} concluído", "Entre para continuar daqui", "Entrar e continuar", "Experimentar desde o início",
    "Cartão de cena", "Ver no vídeo", "Primeira conclusão", "{title} concluído", "Parou no trecho {n}", "Selo de {title}", "Selo com borda dourada", "{n} / 3 estrelas", "Cartões de cena {n} / 5",
    "Correr de novo", "Correr de novo · restam {n}", "Mais 1 corrida por {cost}", "Esta semana", "Geral", "Ranking geral", "Corrida Favorita · {title}", "Correr este vídeo", "Selo do mapa de conteúdo", "Abrir mapa", "Mapa de conteúdo"],
  fr: ["Voyage à Andong", "Carte de contenu", "{n} sections", "{n} parties gratuites aujourd'hui", "Terminez-la en premier pour un tampon et {m} · D-{d}", "Terminez-la en premier pour un tampon · D-{d}", "Commencer à courir",
    "{title} : prêt à partir", "Reprenez ici", "Continuer à courir", "Section {n} terminée", "Connectez-vous pour reprendre ici", "Se connecter et continuer", "Essayer depuis le début",
    "Carte de scène", "Voir dans la vidéo", "Première réussite", "{title} terminé", "Arrêt dans la section {n}", "Tampon {title}", "Tampon à bord doré", "{n} / 3 étoiles", "Cartes de scène {n} / 5",
    "Courir encore", "Courir encore · {n} restantes", "1 partie de plus pour {cost}", "Cette semaine", "Général", "Classement général", "Course favorite · {title}", "Courir cette vidéo", "Tampon de carte de contenu", "Ouvrir la carte", "Carte de contenu"],
  ru: ["Поездка в Андон", "Карта контента", "Участков: {n}", "Сегодня {n} бесплатных забега", "Пройдите первым — получите печать и {m} · D-{d}", "Пройдите первым — получите печать · D-{d}", "Начать бег",
    "{title}: приготовьтесь", "Продолжим отсюда", "Продолжить бег", "Участок {n} пройден", "Войдите, чтобы продолжить отсюда", "Войти и продолжить", "Начать с начала",
    "Карточка сцены", "Смотреть в видео", "Первое прохождение", "{title} пройден", "Остановка на участке {n}", "Печать «{title}»", "Печать с золотым ободком", "Звёзд: {n} / 3", "Карточки сцен {n} / 5",
    "Бежать ещё раз", "Бежать ещё раз · осталось {n}", "Ещё забег за {cost}", "Неделя", "За всё время", "Общий рейтинг", "Любимый забег · {title}", "Пробежать это видео", "Печать карты контента", "Открыть карту", "Карта контента"],
  mn: ["Андонгийн аялал", "Контентын газрын зураг", "{n} хэсэг", "Өнөөдөр {n} үнэгүй тоглолт", "Анх дуусгавал тамга ба {m} · D-{d}", "Анх дуусгавал тамга · D-{d}", "Гүйж эхлэх",
    "{title}: бэлд", "Эндээс үргэлжлүүл", "Үргэлжлүүлэн гүйх", "{n}-р хэсэг дууслаа", "Нэвтэрвэл эндээс үргэлжлүүлнэ", "Нэвтэрч үргэлжлүүлэх", "Эхнээс нь туршиж үзэх",
    "Үзэгдлийн карт", "Бичлэгээс харах", "Анхны дүүргэлт", "{title} дууслаа", "{n}-р хэсэгт зогслоо", "{title} тамга", "Алтан ирмэгтэй тамга", "Од {n} / 3", "Үзэгдлийн карт {n} / 5",
    "Дахин гүйх", "Дахин гүйх · {n} үлдсэн", "{cost}-аар 1 тоглолт нэмэх", "Энэ долоо хоног", "Бүгд", "Нийт чансаа", "Дуртай хүний гүйлт · {title}", "Энэ бичлэгийг гүйх", "Контентын газрын зургийн тамга", "Газрын зураг нээх", "Контентын газрын зураг"],
};

export const PLACES: Record<AppLocale, readonly string[]> = {
  ko: ["양평 휴게소", "런앤뮤직 페스티벌", "호텔 찜닭 야식", "하회마을", "월영교 야경"],
  en: ["Yangpyeong Rest Stop", "Run & Music Festival", "Hotel Jjimdak Night Meal", "Hahoe Village", "Woryeonggyo Bridge at Night"],
  ja: ["楊平サービスエリア", "ラン&ミュージックフェスティバル", "ホテルでチムタク夜食", "河回村", "月映橋の夜景"],
  "zh-Hans": ["杨平休息站", "Run&Music音乐节", "酒店炖鸡夜宵", "河回村", "月映桥夜景"],
  "zh-Hant": ["楊平休息站", "Run&Music音樂節", "飯店燉雞宵夜", "河回村", "月映橋夜景"],
  es: ["Área de descanso de Yangpyeong", "Run & Music Festival", "Cena nocturna de jjimdak en el hotel", "Aldea de Hahoe", "Puente Woryeonggyo de noche"],
  id: ["Tempat istirahat Yangpyeong", "Run & Music Festival", "Makan malam jjimdak di hotel", "Desa Hahoe", "Jembatan Woryeonggyo di malam hari"],
  vi: ["Trạm dừng chân Yangpyeong", "Lễ hội Run & Music", "Bữa khuya jjimdak ở khách sạn", "Làng Hahoe", "Cầu Woryeonggyo về đêm"],
  th: ["จุดพักรถยังพยอง", "เทศกาล Run & Music", "กินจิมดักมื้อดึกที่โรงแรม", "หมู่บ้านฮาฮเว", "สะพานวอริยองกโยยามค่ำคืน"],
  pt: ["Área de descanso de Yangpyeong", "Run & Music Festival", "Ceia de jjimdak no hotel", "Vila de Hahoe", "Ponte Woryeonggyo à noite"],
  fr: ["Aire de repos de Yangpyeong", "Run & Music Festival", "Jjimdak de nuit à l'hôtel", "Village de Hahoe", "Pont Woryeonggyo de nuit"],
  ru: ["Зона отдыха Янпхён", "Фестиваль Run & Music", "Ночной ужин с чимтаком в отеле", "Деревня Хахве", "Мост Воряонгё ночью"],
  mn: ["Янпёнгийн амралтын цэг", "Run & Music наадам", "Зочид буудлын шөнийн чимдак", "Хахве тосгон", "Воряонгё гүүрийн шөнийн дүр"],
};

export function fillCourse(text: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce((out, [key, value]) => out.replaceAll(`{${key}}`, String(value)), text);
}

export function getCourseCopy(locale: string): CourseCopy {
  const row = table[parseAppLocale(locale)];
  return Object.fromEntries(keys.map((key, index) => [key, row[index]])) as CourseCopy;
}

export function coursePlaces(locale: string) {
  return PLACES[parseAppLocale(locale)];
}

/** "+100 마일리지" style text for the reward amount. */
export function courseMileage(value: number, locale: string, sign = false) {
  return formatMileage(value, locale, sign ? "always" : "auto");
}
