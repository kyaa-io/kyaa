import type { AppLocale } from "@/i18n/locales";

/** The live schedule detail page (LIVE-SCHEDULE-DETAIL-IMPL-1204). `{time}`·`{platform}`·`{name}` are filled in by the page. */
type ScheduleDetailText = {
  calendar: string; live: string; ended: string; broadcastEnded: string; scheduleEnded: string; startsIn: string;
  watchOn: string; replayOn: string; addCalendar: string; loginSubscribe: string; share: string; copied: string; copyFailed: string;
  fanpage: string; others: string; notFound: string; error: string;
};

const text = {
  ko: { calendar: "라이브 캘린더", live: "LIVE", ended: "종료", broadcastEnded: "방송이 끝났어요", scheduleEnded: "일정이 끝났어요", startsIn: "시작까지 {time}",
    watchOn: "{platform}에서 보기", replayOn: "{platform}에서 다시보기", addCalendar: "캘린더에 추가", loginSubscribe: "로그인하고 알림 받기", share: "공유", copied: "링크를 복사했어요", copyFailed: "링크를 복사하지 못했어요",
    fanpage: "팬페이지", others: "{name}의 다른 방송", notFound: "찾는 일정이 없어요", error: "일정을 불러오지 못했어요" },
  en: { calendar: "Live calendar", live: "LIVE", ended: "Ended", broadcastEnded: "This show has ended", scheduleEnded: "This event has ended", startsIn: "Starts in {time}",
    watchOn: "Watch on {platform}", replayOn: "Watch the replay on {platform}", addCalendar: "Add to calendar", loginSubscribe: "Log in to get a reminder", share: "Share", copied: "Link copied", copyFailed: "Couldn't copy the link",
    fanpage: "Fan page", others: "More shows from {name}", notFound: "Schedule not found", error: "Couldn't load the schedule" },
  ja: { calendar: "ライブカレンダー", live: "LIVE", ended: "終了", broadcastEnded: "配信は終了しました", scheduleEnded: "予定は終了しました", startsIn: "開始まで{time}",
    watchOn: "{platform}で見る", replayOn: "{platform}でアーカイブを見る", addCalendar: "カレンダーに追加", loginSubscribe: "ログインして通知を受け取る", share: "共有", copied: "リンクをコピーしました", copyFailed: "リンクをコピーできませんでした",
    fanpage: "ファンページ", others: "{name}のほかの配信", notFound: "予定が見つかりません", error: "予定を読み込めませんでした" },
  "zh-Hans": { calendar: "直播日历", live: "LIVE", ended: "已结束", broadcastEnded: "直播已结束", scheduleEnded: "日程已结束", startsIn: "距开始 {time}",
    watchOn: "在{platform}观看", replayOn: "在{platform}看回放", addCalendar: "添加到日历", loginSubscribe: "登录后接收提醒", share: "分享", copied: "已复制链接", copyFailed: "无法复制链接",
    fanpage: "粉丝页", others: "{name}的其他直播", notFound: "未找到该日程", error: "无法加载日程" },
  "zh-Hant": { calendar: "直播行事曆", live: "LIVE", ended: "已結束", broadcastEnded: "直播已結束", scheduleEnded: "行程已結束", startsIn: "距開始 {time}",
    watchOn: "在{platform}觀看", replayOn: "在{platform}看重播", addCalendar: "加入行事曆", loginSubscribe: "登入後接收提醒", share: "分享", copied: "已複製連結", copyFailed: "無法複製連結",
    fanpage: "粉絲頁", others: "{name}的其他直播", notFound: "找不到這個行程", error: "無法載入行程" },
  es: { calendar: "Calendario de directos", live: "LIVE", ended: "Finalizado", broadcastEnded: "El directo ha terminado", scheduleEnded: "El evento ha terminado", startsIn: "Empieza en {time}",
    watchOn: "Ver en {platform}", replayOn: "Ver la repetición en {platform}", addCalendar: "Añadir al calendario", loginSubscribe: "Inicia sesión para recibir un aviso", share: "Compartir", copied: "Enlace copiado", copyFailed: "No se pudo copiar el enlace",
    fanpage: "Página de fans", others: "Más directos de {name}", notFound: "No se encontró el evento", error: "No se pudo cargar el evento" },
  id: { calendar: "Kalender live", live: "LIVE", ended: "Selesai", broadcastEnded: "Siaran sudah selesai", scheduleEnded: "Acara sudah selesai", startsIn: "Mulai dalam {time}",
    watchOn: "Tonton di {platform}", replayOn: "Tonton ulang di {platform}", addCalendar: "Tambah ke kalender", loginSubscribe: "Masuk untuk dapat pengingat", share: "Bagikan", copied: "Tautan disalin", copyFailed: "Gagal menyalin tautan",
    fanpage: "Halaman penggemar", others: "Siaran lain dari {name}", notFound: "Jadwal tidak ditemukan", error: "Gagal memuat jadwal" },
  vi: { calendar: "Lịch phát trực tiếp", live: "LIVE", ended: "Đã kết thúc", broadcastEnded: "Buổi phát đã kết thúc", scheduleEnded: "Sự kiện đã kết thúc", startsIn: "Bắt đầu sau {time}",
    watchOn: "Xem trên {platform}", replayOn: "Xem lại trên {platform}", addCalendar: "Thêm vào lịch", loginSubscribe: "Đăng nhập để nhận nhắc nhở", share: "Chia sẻ", copied: "Đã sao chép liên kết", copyFailed: "Không sao chép được liên kết",
    fanpage: "Trang fan", others: "Buổi phát khác của {name}", notFound: "Không tìm thấy lịch", error: "Không tải được lịch" },
  th: { calendar: "ปฏิทินไลฟ์", live: "LIVE", ended: "จบแล้ว", broadcastEnded: "ไลฟ์จบแล้ว", scheduleEnded: "กิจกรรมจบแล้ว", startsIn: "เริ่มในอีก {time}",
    watchOn: "ดูบน {platform}", replayOn: "ดูย้อนหลังบน {platform}", addCalendar: "เพิ่มลงปฏิทิน", loginSubscribe: "เข้าสู่ระบบเพื่อรับการแจ้งเตือน", share: "แชร์", copied: "คัดลอกลิงก์แล้ว", copyFailed: "คัดลอกลิงก์ไม่ได้",
    fanpage: "แฟนเพจ", others: "ไลฟ์อื่นของ {name}", notFound: "ไม่พบกำหนดการนี้", error: "โหลดกำหนดการไม่ได้" },
  pt: { calendar: "Calendário de lives", live: "LIVE", ended: "Encerrada", broadcastEnded: "A live terminou", scheduleEnded: "O evento terminou", startsIn: "Começa em {time}",
    watchOn: "Assistir no {platform}", replayOn: "Ver a reprise no {platform}", addCalendar: "Adicionar ao calendário", loginSubscribe: "Entre para receber um lembrete", share: "Compartilhar", copied: "Link copiado", copyFailed: "Não foi possível copiar o link",
    fanpage: "Página de fãs", others: "Mais lives de {name}", notFound: "Evento não encontrado", error: "Não foi possível carregar o evento" },
  fr: { calendar: "Calendrier des directs", live: "LIVE", ended: "Terminé", broadcastEnded: "Le direct est terminé", scheduleEnded: "L'événement est terminé", startsIn: "Début dans {time}",
    watchOn: "Regarder sur {platform}", replayOn: "Revoir sur {platform}", addCalendar: "Ajouter au calendrier", loginSubscribe: "Connectez-vous pour recevoir un rappel", share: "Partager", copied: "Lien copié", copyFailed: "Impossible de copier le lien",
    fanpage: "Page fan", others: "Autres directs de {name}", notFound: "Événement introuvable", error: "Impossible de charger l'événement" },
  ru: { calendar: "Календарь эфиров", live: "LIVE", ended: "Завершён", broadcastEnded: "Эфир завершён", scheduleEnded: "Событие завершено", startsIn: "До начала {time}",
    watchOn: "Смотреть на {platform}", replayOn: "Смотреть запись на {platform}", addCalendar: "Добавить в календарь", loginSubscribe: "Войдите, чтобы получить напоминание", share: "Поделиться", copied: "Ссылка скопирована", copyFailed: "Не удалось скопировать ссылку",
    fanpage: "Фан-страница", others: "Другие эфиры: {name}", notFound: "Событие не найдено", error: "Не удалось загрузить событие" },
  mn: { calendar: "Шууд дамжуулалтын календарь", live: "LIVE", ended: "Дууссан", broadcastEnded: "Дамжуулалт дууссан", scheduleEnded: "Арга хэмжээ дууссан", startsIn: "Эхлэх хүртэл {time}",
    watchOn: "{platform} дээр үзэх", replayOn: "{platform} дээр дахин үзэх", addCalendar: "Календарьт нэмэх", loginSubscribe: "Сануулга авахын тулд нэвтэрнэ үү", share: "Хуваалцах", copied: "Холбоосыг хуулсан", copyFailed: "Холбоосыг хуулж чадсангүй",
    fanpage: "Фэн хуудас", others: "{name}-ийн бусад дамжуулалт", notFound: "Хуваарь олдсонгүй", error: "Хуваарийг ачаалж чадсангүй" },
} satisfies Record<AppLocale, ScheduleDetailText>;

export function scheduleDetailCopy(locale: AppLocale) {
  const t = text[locale];
  const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
  return { ...t, fill };
}
