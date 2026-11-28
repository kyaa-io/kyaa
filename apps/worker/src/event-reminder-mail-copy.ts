/**
 * Event reminder mail copy for the 13 site languages. A new reminder kind adds its own five message fields; the footer
 * lines are shared. The closing line keeps {date}, {time} and {dday}. Every sentence states a rule the product
 * enforces: the raffle check-in +1 needs that creator's Fan Passport and its day turns over on Korea time.
 */
export const REMINDER_LOCALES = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "id", "vi", "th", "pt", "fr", "ru", "mn"] as const;
export type ReminderLocale = (typeof REMINDER_LOCALES)[number];
export type ReminderKind = "raffle_attendance";

export interface ReminderMessage {
  /** Subject (after the advertising mark) and heading. */
  title: string;
  action: string;
  condition: string;
  closes: string;
  button: string;
}

export interface ReminderFooter {
  /** Marks the mail as advertising and says why this member receives it. */
  adNotice: string;
  /** kyaa mail signature (user rule 2026-11-06). */
  luckyDraw: string;
  home: string;
  instagram: string;
  settings: string;
  unsubscribe: string;
}

export const REMINDER_MESSAGES: Record<ReminderKind, Record<ReminderLocale, ReminderMessage>> = {
  raffle_attendance: {
    ko: {
      title: "오늘 출석하면 래플 당첨 기회 +1",
      action: "오늘(한국 시간) Fan Passport가 있는 팬페이지에서 출석하면 kyaa 래플 당첨 기회가 1회 늘어요.",
      condition: "Fan Passport가 없으면 그 크리에이터의 팬페이지에서 먼저 받아 주세요.",
      closes: "래플은 {date} {time}(한국 시간)에 마감해요. ({dday})",
      button: "래플 보기",
    },
    en: {
      title: "Check in today for 1 more raffle chance",
      action: "Check in today (Korea time) on a fan page where you have the creator’s Fan Passport to get 1 more chance in the kyaa raffle.",
      condition: "If you don’t have a Fan Passport yet, get one on the creator’s fan page first.",
      closes: "The raffle closes on {date} at {time} KST ({dday}).",
      button: "View raffle",
    },
    ja: {
      title: "今日の出席でラッフルの当選チャンス+1",
      action: "今日（韓国時間）、そのクリエイターのFan Passportを持っているファンページで出席すると、kyaaラッフルの当選チャンスが1回増えます。",
      condition: "Fan Passportがない場合は、先にそのクリエイターのファンページで受け取ってください。",
      closes: "ラッフルの締め切りは{date} {time}（韓国時間）です。（{dday}）",
      button: "ラッフルを見る",
    },
    "zh-Hans": {
      title: "今天签到，中奖机会 +1",
      action: "今天（韩国时间）在你持有该创作者 Fan Passport 的粉丝页面签到，kyaa 抽奖的中奖机会就增加 1 次。",
      condition: "如果还没有 Fan Passport，请先在该创作者的粉丝页面领取。",
      closes: "抽奖将于{date} {time}（韩国时间）截止。（{dday}）",
      button: "查看抽奖",
    },
    "zh-Hant": {
      title: "今天簽到，中獎機會 +1",
      action: "今天（韓國時間）在你持有該創作者 Fan Passport 的粉絲專頁簽到，kyaa 抽獎的中獎機會就增加 1 次。",
      condition: "如果還沒有 Fan Passport，請先到該創作者的粉絲專頁領取。",
      closes: "抽獎將於{date} {time}（韓國時間）截止。（{dday}）",
      button: "查看抽獎",
    },
    es: {
      title: "Registra tu asistencia hoy: +1 oportunidad en el sorteo",
      action: "Registra hoy (hora de Corea) tu asistencia en una página de fans donde tengas el Fan Passport de ese creador y sumarás 1 oportunidad en el sorteo de kyaa.",
      condition: "Si aún no tienes el Fan Passport, consíguelo primero en la página de fans del creador.",
      closes: "El sorteo cierra el {date} a las {time}, hora de Corea ({dday}).",
      button: "Ver el sorteo",
    },
    id: {
      title: "Check-in hari ini, +1 peluang undian",
      action: "Check-in hari ini (waktu Korea) di halaman penggemar tempat kamu punya Fan Passport kreator tersebut untuk mendapat 1 peluang tambahan di undian kyaa.",
      condition: "Kalau belum punya Fan Passport, ambil dulu di halaman penggemar kreator itu.",
      closes: "Undian ditutup pada {date} pukul {time} waktu Korea ({dday}).",
      button: "Lihat undian",
    },
    vi: {
      title: "Điểm danh hôm nay, thêm 1 cơ hội bốc thăm",
      action: "Hôm nay (giờ Hàn Quốc), hãy điểm danh trên trang fan mà bạn có Fan Passport của nhà sáng tạo đó để có thêm 1 cơ hội trong đợt bốc thăm của kyaa.",
      condition: "Nếu chưa có Fan Passport, hãy nhận trước trên trang fan của nhà sáng tạo đó.",
      closes: "Bốc thăm đóng vào {time} ngày {date}, giờ Hàn Quốc ({dday}).",
      button: "Xem bốc thăm",
    },
    th: {
      title: "เช็กอินวันนี้ รับสิทธิ์ลุ้นรางวัลเพิ่ม 1 สิทธิ์",
      action: "เช็กอินวันนี้ (เวลาเกาหลี) ที่หน้าแฟนเพจที่คุณมี Fan Passport ของครีเอเตอร์คนนั้น เพื่อรับสิทธิ์ลุ้นรางวัลเพิ่ม 1 สิทธิ์ในการจับรางวัล kyaa",
      condition: "ถ้ายังไม่มี Fan Passport ให้รับก่อนที่หน้าแฟนเพจของครีเอเตอร์คนนั้น",
      closes: "การจับรางวัลปิดรับวันที่ {date} เวลา {time} น. ตามเวลาเกาหลี ({dday})",
      button: "ดูการจับรางวัล",
    },
    pt: {
      title: "Faça check-in hoje: +1 chance no sorteio",
      action: "Faça check-in hoje (horário da Coreia) numa página de fãs em que você tenha o Fan Passport do criador e ganhe 1 chance a mais no sorteio da kyaa.",
      condition: "Se ainda não tiver o Fan Passport, pegue primeiro na página de fãs desse criador.",
      closes: "O sorteio encerra em {date}, às {time} no horário da Coreia ({dday}).",
      button: "Ver sorteio",
    },
    fr: {
      title: "Signalez votre présence aujourd’hui : +1 chance au tirage",
      action: "Signalez aujourd’hui (heure de Corée) votre présence sur la page de fans d’un créateur dont vous avez le Fan Passport pour obtenir 1 chance de plus au tirage kyaa.",
      condition: "Si vous n’avez pas encore ce Fan Passport, obtenez-le d’abord sur la page de fans du créateur.",
      closes: "Le tirage ferme le {date} à {time}, heure de Corée ({dday}).",
      button: "Voir le tirage",
    },
    ru: {
      title: "Отметьтесь сегодня: +1 шанс в розыгрыше",
      action: "Отметьтесь сегодня (по корейскому времени) на фан-странице автора, чей Fan Passport у вас есть, и получите ещё 1 шанс в розыгрыше kyaa.",
      condition: "Если у вас ещё нет Fan Passport, сначала получите его на фан-странице этого автора.",
      closes: "Розыгрыш закрывается {date} в {time} по корейскому времени ({dday}).",
      button: "Открыть розыгрыш",
    },
    mn: {
      title: "Өнөөдөр ирцээ бүртгүүлбэл сугалааны боломж +1",
      action: "Өнөөдөр (Солонгосын цагаар) Fan Passport нь танд байгаа бүтээгчийн фэн хуудсанд ирцээ бүртгүүлбэл kyaa сугалаанд хожих боломж 1-ээр нэмэгдэнэ.",
      condition: "Fan Passport байхгүй бол эхлээд тухайн бүтээгчийн фэн хуудаснаас аваарай.",
      closes: "Сугалаа Солонгосын цагаар {date}-ний {time} цагт хаагдана ({dday}).",
      button: "Сугалааг үзэх",
    },
  },
};

export const REMINDER_FOOTERS: Record<ReminderLocale, ReminderFooter> = {
  ko: {
    adNotice: "광고 메일이에요. kyaa 이벤트·혜택 안내 메일 수신에 동의해서 보내 드려요.",
    luckyDraw: "앞으로도 다양한 경품으로 럭키드로우 이벤트를 진행할 예정입니다. 사이트에 종종 방문해 주시고 많은 관심 부탁드립니다.",
    home: "kyaa 바로가기", instagram: "공식 인스타그램", settings: "알림 설정", unsubscribe: "수신 거부",
  },
  en: {
    adNotice: "This is an advertisement. You’re receiving it because you agreed to kyaa event and offer emails.",
    luckyDraw: "We plan to hold more lucky draws with a variety of prizes. Please visit the site from time to time.",
    home: "Visit kyaa", instagram: "Official Instagram", settings: "Notification settings", unsubscribe: "Unsubscribe (수신 거부)",
  },
  ja: {
    adNotice: "これは広告メールです。kyaaのイベント・特典のお知らせメールの受信に同意されたため、お送りしています。",
    luckyDraw: "今後もさまざまな賞品のラッキードローを開催する予定です。ときどきサイトをのぞいてみてください。",
    home: "kyaaを開く", instagram: "公式Instagram", settings: "通知設定", unsubscribe: "配信停止（수신 거부）",
  },
  "zh-Hans": {
    adNotice: "这是一封广告邮件。你已同意接收 kyaa 的活动与优惠邮件，因此收到本邮件。",
    luckyDraw: "我们今后还计划举办多种奖品的幸运抽奖。欢迎常来网站看看。",
    home: "前往 kyaa", instagram: "官方 Instagram", settings: "通知设置", unsubscribe: "退订（수신 거부）",
  },
  "zh-Hant": {
    adNotice: "這是一封廣告郵件。你已同意接收 kyaa 的活動與優惠郵件，因此收到本郵件。",
    luckyDraw: "我們之後也預計舉辦多種獎品的幸運抽獎。歡迎常來網站看看。",
    home: "前往 kyaa", instagram: "官方 Instagram", settings: "通知設定", unsubscribe: "取消訂閱（수신 거부）",
  },
  es: {
    adNotice: "Este es un correo publicitario. Lo recibes porque aceptaste los correos de eventos y ofertas de kyaa.",
    luckyDraw: "Pensamos organizar más sorteos con distintos premios. Visita el sitio de vez en cuando.",
    home: "Ir a kyaa", instagram: "Instagram oficial", settings: "Ajustes de notificaciones", unsubscribe: "Darse de baja (수신 거부)",
  },
  id: {
    adNotice: "Ini email iklan. Kamu menerimanya karena menyetujui email acara dan penawaran dari kyaa.",
    luckyDraw: "Kami berencana mengadakan lebih banyak lucky draw dengan beragam hadiah. Mampirlah ke situs sesekali.",
    home: "Buka kyaa", instagram: "Instagram resmi", settings: "Pengaturan notifikasi", unsubscribe: "Berhenti berlangganan (수신 거부)",
  },
  vi: {
    adNotice: "Đây là email quảng cáo. Bạn nhận được vì đã đồng ý nhận email sự kiện và ưu đãi của kyaa.",
    luckyDraw: "Chúng tôi dự định tổ chức thêm các đợt bốc thăm may mắn với nhiều phần thưởng. Thỉnh thoảng hãy ghé trang web nhé.",
    home: "Mở kyaa", instagram: "Instagram chính thức", settings: "Cài đặt thông báo", unsubscribe: "Hủy đăng ký (수신 거부)",
  },
  th: {
    adNotice: "อีเมลนี้เป็นโฆษณา คุณได้รับเพราะยินยอมรับอีเมลข่าวกิจกรรมและสิทธิพิเศษจาก kyaa",
    luckyDraw: "เรามีแผนจัดลัคกี้ดรอว์พร้อมของรางวัลหลากหลายต่อไป แวะมาที่เว็บไซต์ได้เรื่อย ๆ",
    home: "ไปที่ kyaa", instagram: "Instagram ทางการ", settings: "ตั้งค่าการแจ้งเตือน", unsubscribe: "ยกเลิกการรับอีเมล (수신 거부)",
  },
  pt: {
    adNotice: "Este é um e-mail publicitário. Você o recebe porque aceitou os e-mails de eventos e ofertas da kyaa.",
    luckyDraw: "Pretendemos fazer mais sorteios com prêmios variados. Visite o site de vez em quando.",
    home: "Ir para a kyaa", instagram: "Instagram oficial", settings: "Configurações de notificações", unsubscribe: "Cancelar inscrição (수신 거부)",
  },
  fr: {
    adNotice: "Ceci est un e-mail publicitaire. Vous le recevez car vous avez accepté les e-mails d’événements et d’offres de kyaa.",
    luckyDraw: "Nous prévoyons d’autres tirages au sort avec des lots variés. Passez sur le site de temps en temps.",
    home: "Aller sur kyaa", instagram: "Instagram officiel", settings: "Paramètres de notification", unsubscribe: "Se désabonner (수신 거부)",
  },
  ru: {
    adNotice: "Это рекламное письмо. Вы получили его, потому что согласились получать письма kyaa о событиях и предложениях.",
    luckyDraw: "Мы планируем и дальше проводить розыгрыши с разными призами. Заглядывайте на сайт.",
    home: "Перейти на kyaa", instagram: "Официальный Instagram", settings: "Настройки уведомлений", unsubscribe: "Отписаться (수신 거부)",
  },
  mn: {
    adNotice: "Энэ бол сурталчилгааны имэйл. Та kyaa-ийн арга хэмжээ, урамшууллын имэйл авахыг зөвшөөрсөн тул илгээж байна.",
    luckyDraw: "Бид цаашид ч олон төрлийн шагналтай азын сугалаа зохион байгуулахаар төлөвлөж байна. Сайтаар үе үе зочлоорой.",
    home: "kyaa руу очих", instagram: "Албан ёсны Instagram", settings: "Мэдэгдлийн тохиргоо", unsubscribe: "Захиалга цуцлах (수신 거부)",
  },
};
