import type { AppLocale } from "../locales";

/**
 * 브라우저 알림 허락을 묻는 한 줄(WEB-PUSH-ENABLE-1129): 응모 직후·최애 고른 직후에 우리 화면에서 먼저 묻고, 동의하면 브라우저 허락 창이 뜬다.
 * install은 iPhone Safari가 홈 화면에 추가한 앱에서만 웹 푸시를 받기 때문에 그때만 보이는 방법 한 줄이다.
 */
export const webPushPromptKeys = ["ask", "allow", "later", "done", "failed", "install"] as const;
export type WebPushPromptKey = (typeof webPushPromptKeys)[number];
type Copy = Record<WebPushPromptKey, string>;

export const webPushPrompt = {
  ko: { ask: "최애 새 글·응모 결과를 알려 드릴까요?", allow: "알림 받기", later: "나중에", done: "알림을 켰어요", failed: "알림을 켜지 못했어요. 다시 시도해 주세요.", install: "iPhone은 공유 버튼에서 ‘홈 화면에 추가’한 뒤 그 아이콘으로 열면 알림을 받을 수 있어요." },
  en: { ask: "Want to hear about new posts from your favorite and your raffle result?", allow: "Turn on", later: "Not now", done: "Notifications are on", failed: "Couldn't turn on notifications. Try again.", install: "On iPhone, tap Share → Add to Home Screen, then open kyaa from that icon to get notifications." },
  ja: { ask: "推しの新しい投稿とラッフルの結果をお知らせしましょうか？", allow: "通知を受け取る", later: "あとで", done: "通知をオンにしました", failed: "通知をオンにできませんでした。もう一度お試しください。", install: "iPhoneは共有ボタンから「ホーム画面に追加」して、そのアイコンから開くと通知を受け取れます。" },
  "zh-Hans": { ask: "要通知你本命的新帖和抽奖结果吗？", allow: "开启通知", later: "以后再说", done: "已开启通知", failed: "无法开启通知，请重试。", install: "iPhone 请点分享按钮选择“添加到主屏幕”，再从该图标打开即可接收通知。" },
  "zh-Hant": { ask: "要通知你本命的新貼文和抽獎結果嗎？", allow: "開啟通知", later: "稍後再說", done: "已開啟通知", failed: "無法開啟通知，請再試一次。", install: "iPhone 請點分享按鈕選擇「加入主畫面」，再從該圖示開啟即可接收通知。" },
  es: { ask: "¿Quieres que te avisemos de las nuevas publicaciones de tu favorito y del resultado del sorteo?", allow: "Activar", later: "Ahora no", done: "Notificaciones activadas", failed: "No se pudieron activar las notificaciones. Inténtalo de nuevo.", install: "En iPhone, toca Compartir → Añadir a pantalla de inicio y abre kyaa desde ese icono para recibir notificaciones." },
  id: { ask: "Mau diberi tahu soal postingan baru bias-mu dan hasil undian?", allow: "Aktifkan", later: "Nanti saja", done: "Notifikasi aktif", failed: "Gagal mengaktifkan notifikasi. Coba lagi.", install: "Di iPhone, ketuk Bagikan → Tambahkan ke Layar Utama, lalu buka kyaa dari ikon itu untuk menerima notifikasi." },
  vi: { ask: "Bạn muốn nhận thông báo về bài viết mới của thần tượng và kết quả rút thăm không?", allow: "Bật thông báo", later: "Để sau", done: "Đã bật thông báo", failed: "Không thể bật thông báo. Hãy thử lại.", install: "Trên iPhone, chạm Chia sẻ → Thêm vào Màn hình chính, rồi mở kyaa từ biểu tượng đó để nhận thông báo." },
  th: { ask: "ให้แจ้งเตือนโพสต์ใหม่ของศิลปินที่ชอบและผลการจับรางวัลไหม", allow: "เปิดการแจ้งเตือน", later: "ไว้ทีหลัง", done: "เปิดการแจ้งเตือนแล้ว", failed: "เปิดการแจ้งเตือนไม่สำเร็จ ลองอีกครั้ง", install: "บน iPhone ให้แตะปุ่มแชร์ → เพิ่มลงในหน้าจอโฮม แล้วเปิด kyaa จากไอคอนนั้นเพื่อรับการแจ้งเตือน" },
  pt: { ask: "Quer ser avisado sobre novas publicações do seu favorito e o resultado do sorteio?", allow: "Ativar", later: "Agora não", done: "Notificações ativadas", failed: "Não foi possível ativar as notificações. Tente de novo.", install: "No iPhone, toque em Compartilhar → Adicionar à Tela de Início e abra o kyaa por esse ícone para receber notificações." },
  fr: { ask: "Voulez-vous être prévenu des nouveaux posts de votre favori et du résultat du tirage ?", allow: "Activer", later: "Plus tard", done: "Notifications activées", failed: "Impossible d’activer les notifications. Réessayez.", install: "Sur iPhone, touchez Partager → Sur l’écran d’accueil, puis ouvrez kyaa depuis cette icône pour recevoir les notifications." },
  ru: { ask: "Сообщать о новых публикациях вашего кумира и результатах розыгрыша?", allow: "Включить", later: "Позже", done: "Уведомления включены", failed: "Не удалось включить уведомления. Попробуйте ещё раз.", install: "На iPhone нажмите «Поделиться» → «На экран „Домой“» и откройте kyaa с этого значка, чтобы получать уведомления." },
  mn: { ask: "Дуртай уран бүтээлчийнхээ шинэ нийтлэл, сугалааны үр дүнг мэдэгдэх үү?", allow: "Мэдэгдэл асаах", later: "Дараа", done: "Мэдэгдэл асалаа", failed: "Мэдэгдэл асаах чадсангүй. Дахин оролдоно уу.", install: "iPhone дээр Хуваалцах → Үндсэн дэлгэцэнд нэмэх дарж, kyaa-г тэр дүрсээр нээвэл мэдэгдэл авна." },
} satisfies Record<AppLocale, Copy>;

export const webPushPromptText = (locale: AppLocale, key: WebPushPromptKey) => webPushPrompt[locale][key];
