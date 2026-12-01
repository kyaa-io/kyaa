import type { AppLocale } from "@/i18n/locales";

type CommerceText = {
  brands: string; live: string; pastLive: string; liveNow: string; youtube: string; calendar: string;
  founder: string; operator: string; host: string; onAir: string; noBrands: string; notFound: string; error: string; retry: string; newWindow: string; stream: string;
};

const text = {
  ko: { brands: "브랜드", live: "라이브 방송", pastLive: "지난 방송", liveNow: "지금 유튜브 라이브", youtube: "YouTube에서 보기", calendar: "캘린더",
    founder: "국내 론칭", operator: "직접 운영", host: "방송 진행", onAir: "방송 중", noBrands: "등록된 브랜드가 없어요", notFound: "찾는 브랜드가 없어요", error: "브랜드를 불러오지 못했어요", retry: "다시 시도", stream: "방송", newWindow: "새 창" },
  en: { brands: "Brands", live: "Live shows", pastLive: "Past live shows", liveNow: "Live on YouTube now", youtube: "Watch on YouTube", calendar: "Calendar",
    founder: "Launched in Korea", operator: "Run by the creator", host: "Hosted on live", onAir: "On air", noBrands: "No brands yet", notFound: "Brand not found", error: "Couldn't load the brands", retry: "Retry", stream: "Stream", newWindow: "new window" },
  ja: { brands: "ブランド", live: "ライブ配信", pastLive: "過去の配信", liveNow: "YouTubeでライブ配信中", youtube: "YouTubeで見る", calendar: "カレンダー",
    founder: "韓国で立ち上げ", operator: "本人が運営", host: "ライブで紹介", onAir: "配信中", noBrands: "ブランドはまだありません", notFound: "ブランドが見つかりません", error: "ブランドを読み込めませんでした", retry: "再試行", stream: "配信", newWindow: "新しいウィンドウ" },
  "zh-Hans": { brands: "品牌", live: "直播", pastLive: "往期直播", liveNow: "YouTube 正在直播", youtube: "在 YouTube 观看", calendar: "日历",
    founder: "在韩国推出", operator: "本人运营", host: "直播带货", onAir: "直播中", noBrands: "暂无品牌", notFound: "未找到该品牌", error: "无法加载品牌", retry: "重试", stream: "直播", newWindow: "新窗口" },
  "zh-Hant": { brands: "品牌", live: "直播", pastLive: "過往直播", liveNow: "YouTube 正在直播", youtube: "在 YouTube 觀看", calendar: "行事曆",
    founder: "在韓國推出", operator: "本人經營", host: "直播介紹", onAir: "直播中", noBrands: "尚無品牌", notFound: "找不到這個品牌", error: "無法載入品牌", retry: "重試", stream: "直播", newWindow: "新視窗" },
  es: { brands: "Marcas", live: "Directos", pastLive: "Directos anteriores", liveNow: "En directo en YouTube", youtube: "Ver en YouTube", calendar: "Calendario",
    founder: "Lanzada en Corea", operator: "Gestionada por el creador", host: "Presentada en directo", onAir: "En directo", noBrands: "Aún no hay marcas", notFound: "No se encontró la marca", error: "No se pudieron cargar las marcas", retry: "Reintentar", stream: "Directo", newWindow: "ventana nueva" },
  id: { brands: "Merek", live: "Siaran langsung", pastLive: "Siaran sebelumnya", liveNow: "Sedang live di YouTube", youtube: "Tonton di YouTube", calendar: "Kalender",
    founder: "Diluncurkan di Korea", operator: "Dikelola kreator", host: "Dibawakan saat live", onAir: "Sedang tayang", noBrands: "Belum ada merek", notFound: "Merek tidak ditemukan", error: "Gagal memuat merek", retry: "Coba lagi", stream: "Siaran", newWindow: "jendela baru" },
  vi: { brands: "Thương hiệu", live: "Phát trực tiếp", pastLive: "Buổi phát trước", liveNow: "Đang phát trực tiếp trên YouTube", youtube: "Xem trên YouTube", calendar: "Lịch",
    founder: "Ra mắt tại Hàn Quốc", operator: "Do nhà sáng tạo vận hành", host: "Giới thiệu khi phát trực tiếp", onAir: "Đang phát", noBrands: "Chưa có thương hiệu", notFound: "Không tìm thấy thương hiệu", error: "Không tải được thương hiệu", retry: "Thử lại", stream: "Luồng", newWindow: "cửa sổ mới" },
  th: { brands: "แบรนด์", live: "ไลฟ์", pastLive: "ไลฟ์ที่ผ่านมา", liveNow: "กำลังไลฟ์บน YouTube", youtube: "ดูบน YouTube", calendar: "ปฏิทิน",
    founder: "เปิดตัวในเกาหลี", operator: "ครีเอเตอร์ดูแลเอง", host: "แนะนำในไลฟ์", onAir: "กำลังไลฟ์", noBrands: "ยังไม่มีแบรนด์", notFound: "ไม่พบแบรนด์นี้", error: "โหลดแบรนด์ไม่ได้", retry: "ลองอีกครั้ง", stream: "ไลฟ์", newWindow: "หน้าต่างใหม่" },
  pt: { brands: "Marcas", live: "Lives", pastLive: "Lives anteriores", liveNow: "Ao vivo no YouTube", youtube: "Assistir no YouTube", calendar: "Calendário",
    founder: "Lançada na Coreia", operator: "Administrada pelo criador", host: "Apresentada em live", onAir: "Ao vivo", noBrands: "Ainda não há marcas", notFound: "Marca não encontrada", error: "Não foi possível carregar as marcas", retry: "Tentar de novo", stream: "Live", newWindow: "nova janela" },
  fr: { brands: "Marques", live: "Directs", pastLive: "Anciens directs", liveNow: "En direct sur YouTube", youtube: "Regarder sur YouTube", calendar: "Calendrier",
    founder: "Lancée en Corée", operator: "Gérée par le créateur", host: "Présentée en direct", onAir: "En direct", noBrands: "Aucune marque pour le moment", notFound: "Marque introuvable", error: "Impossible de charger les marques", retry: "Réessayer", stream: "Direct", newWindow: "nouvelle fenêtre" },
  ru: { brands: "Бренды", live: "Прямые эфиры", pastLive: "Прошедшие эфиры", liveNow: "Сейчас в эфире на YouTube", youtube: "Смотреть на YouTube", calendar: "Календарь",
    founder: "Запущен в Корее", operator: "Под управлением автора", host: "Представлен в эфире", onAir: "В эфире", noBrands: "Брендов пока нет", notFound: "Бренд не найден", error: "Не удалось загрузить бренды", retry: "Повторить", stream: "Эфир", newWindow: "новое окно" },
  mn: { brands: "Брэндүүд", live: "Шууд дамжуулалт", pastLive: "Өмнөх дамжуулалт", liveNow: "YouTube дээр яг одоо шууд", youtube: "YouTube дээр үзэх", calendar: "Календарь",
    founder: "Солонгост нэвтрүүлсэн", operator: "Өөрөө ажиллуулдаг", host: "Шууд дамжуулалтаар танилцуулдаг", onAir: "Шууд", noBrands: "Брэнд алга", notFound: "Брэнд олдсонгүй", error: "Брэндийг ачаалж чадсангүй", retry: "Дахин оролдох", stream: "Дамжуулалт", newWindow: "шинэ цонх" },
} satisfies Record<AppLocale, CommerceText>;

export const commerceCopy = (locale: AppLocale): CommerceText => text[locale];

export const platformName = (platform: "clickmate" | "naver" | "kakao", locale: AppLocale) =>
  platform === "clickmate" ? "Clickmate" : platform === "naver" ? (locale === "ko" ? "네이버 쇼핑라이브" : "Naver Shopping Live") : (locale === "ko" ? "카카오 쇼핑라이브" : "Kakao Shopping Live");
