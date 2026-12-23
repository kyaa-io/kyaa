import type { AppLocale } from "@/i18n/locales";

/** Screen words of the pop-up stamp tour. Brand and product names stay as the brands write them (they come from the tour data). */
export type PopupStampCopy = {
  prizes: string;
  winners: (count: number) => string;
  stamps: string;
  code: string;
  codePlaceholder: string;
  submit: string;
  scan: string;
  close: string;
  login: string;
  stamped: string;
  waiting: string;
  brand: string;
  entered: string;
  wrongCode: (left: number) => string;
  rateLimited: string;
  notOpen: (date: string) => string;
  ended: string;
  checkedIn: (brand: string) => string;
  already: (brand: string) => string;
  failed: string;
  slow: string;
  loading: string;
  retry: string;
  announce: string;
  announceLine: (date: string) => string;
  notice: string;
  terms: string;
  termLines: (hours: string, announce: string) => string[];
  fanpage: string;
  page: string;
  map: string;
  scanHint: string;
};

export const popupStampCopy: Record<AppLocale, PopupStampCopy> = {
  ko: {
    prizes: "당첨 상품", winners: n => `${n}명`, stamps: "출석 도장", code: "출석 코드", codePlaceholder: "4자리 코드",
    submit: "출석하기", scan: "QR 촬영", close: "닫기", login: "로그인하고 출석하기", stamped: "출석 완료", waiting: "출석 전",
    brand: "브랜드 보기", entered: "럭키드로우 응모 완료",
    wrongCode: n => `코드가 맞지 않아요. ${n}번 더 입력할 수 있어요.`, rateLimited: "코드를 여러 번 틀렸어요. 10분 뒤에 다시 입력해 주세요.",
    notOpen: d => `출석은 ${d}부터 받아요.`, ended: "출석이 끝났어요.",
    checkedIn: b => `${b} 출석 완료`, already: b => `${b} 출석은 이미 끝났어요.`, failed: "출석하지 못했어요.", slow: "연결이 늦어요. 다시 시도해 주세요.", loading: "내 출석 기록을 불러오는 중이에요.", retry: "다시 시도",
    announce: "당첨자 발표", announceLine: d => `${d} · Kyaa 공지사항과 이메일`, notice: "공지 보기", terms: "유의사항",
    termLines: (h, a) => [
      "Kyaa에 로그인한 회원 1명이 브랜드마다 1번 출석할 수 있어요.",
      `출석은 팝업 운영 시간(${h})에 현장 코드나 QR로만 받아요.`,
      "5개 브랜드를 모두 출석하면 럭키드로우에 자동으로 응모돼요. 1명은 경품 1개만 받을 수 있어요.",
      `당첨자는 ${a}에 Kyaa 공지사항과 가입한 이메일로 알려 드려요. 수령 방법은 당첨 안내에 적어 드려요.`,
      "경품의 색상과 사이즈는 브랜드 사정에 따라 정해져요.",
      "다른 사람의 계정을 쓰거나 코드를 퍼뜨리는 등 부정하게 참여하면 당첨이 취소될 수 있어요.",
    ],
    fanpage: "팬페이지 둘러보기", page: "팬페이지", map: "지도", scanHint: "부스의 QR 코드를 화면 안에 맞춰 주세요.",
  },
  en: {
    prizes: "Prizes", winners: n => `${n} ${n === 1 ? "winner" : "winners"}`, stamps: "Attendance stamps", code: "Attendance code", codePlaceholder: "4-character code",
    submit: "Check in", scan: "Scan QR", close: "Close", login: "Log in to check in", stamped: "Checked in", waiting: "Not yet",
    brand: "Visit brand", entered: "Entered in the lucky draw",
    wrongCode: n => `That code doesn’t match. ${n} ${n === 1 ? "try" : "tries"} left.`, rateLimited: "Too many wrong codes. Try again in 10 minutes.",
    notOpen: d => `Check-in opens ${d}.`, ended: "Check-in has ended.",
    checkedIn: b => `Checked in at ${b}`, already: b => `You already checked in at ${b}.`, failed: "Couldn’t check in.", slow: "The connection is slow. Please try again.", loading: "Loading your stamps…", retry: "Retry",
    announce: "Winner announcement", announceLine: d => `${d} · Kyaa notices and email`, notice: "View notice", terms: "Terms",
    termLines: (h, a) => [
      "Each logged-in Kyaa member can check in once per brand.",
      `Check-in only works with the on-site code or QR during pop-up hours (${h}).`,
      "Checking in at all five brands enters you in the lucky draw automatically. Each member can win one prize.",
      `Winners will be announced on ${a} in Kyaa notices and by email to the address on the account. Delivery details come with the winner notice.`,
      "Prize colors and sizes are decided by each brand.",
      "Entries using someone else’s account or shared codes may be disqualified.",
    ],
    fanpage: "Visit fan page", page: "Fan page", map: "Map", scanHint: "Fit the booth’s QR code inside the frame.",
  },
  ja: {
    prizes: "賞品", winners: n => `${n}名`, stamps: "出席スタンプ", code: "出席コード", codePlaceholder: "4文字のコード",
    submit: "出席", scan: "QRを読み取る", close: "閉じる", login: "ログインして出席", stamped: "出席済み", waiting: "未出席",
    brand: "ブランドを見る", entered: "ラッキードローに応募済み",
    wrongCode: n => `コードが一致しません。あと${n}回入力できます。`, rateLimited: "コードを何度も間違えました。10分後にもう一度入力してください。",
    notOpen: d => `出席は${d}から受け付けます。`, ended: "出席の受付は終了しました。",
    checkedIn: b => `${b} 出席済み`, already: b => `${b}はすでに出席済みです。`, failed: "出席できませんでした。", slow: "接続が遅れています。もう一度お試しください。", loading: "出席の記録を読み込み中です。", retry: "再試行",
    announce: "当選発表", announceLine: d => `${d} · Kyaaのお知らせとメール`, notice: "お知らせを見る", terms: "注意事項",
    termLines: (h, a) => [
      "Kyaaにログインした会員1名につき、ブランドごとに1回出席できます。",
      `出席はポップアップの営業時間（${h}）に、現地のコードまたはQRでのみ受け付けます。`,
      "5ブランドすべてに出席すると、ラッキードローに自動で応募されます。賞品は1名につき1点です。",
      `当選者は${a}にKyaaのお知らせと登録メールでお知らせします。受け取り方法は当選のご案内に記載します。`,
      "賞品の色とサイズは各ブランドが決めます。",
      "他人のアカウントの使用やコードの拡散など不正な参加は、当選が取り消される場合があります。",
    ],
    fanpage: "ファンページを見る", page: "ファンページ", map: "地図", scanHint: "ブースのQRコードを枠内に合わせてください。",
  },
  "zh-Hans": {
    prizes: "奖品", winners: n => `${n}名`, stamps: "签到印章", code: "签到码", codePlaceholder: "4位签到码",
    submit: "签到", scan: "扫描二维码", close: "关闭", login: "登录后签到", stamped: "已签到", waiting: "未签到",
    brand: "查看品牌", entered: "已参加幸运抽奖",
    wrongCode: n => `签到码不正确。还可以输入${n}次。`, rateLimited: "签到码错误次数过多，请10分钟后再试。",
    notOpen: d => `签到将于${d}开放。`, ended: "签到已结束。",
    checkedIn: b => `${b} 已签到`, already: b => `你已在${b}签到。`, failed: "签到失败。", slow: "网络较慢,请重试。", loading: "正在加载你的签到记录…", retry: "重试",
    announce: "中奖公布", announceLine: d => `${d} · Kyaa公告与邮件`, notice: "查看公告", terms: "注意事项",
    termLines: (h, a) => [
      "每位登录Kyaa的会员在每个品牌可签到一次。",
      `仅在快闪店营业时间（${h}）内通过现场签到码或二维码签到。`,
      "完成全部5个品牌签到后将自动参加幸运抽奖。每人最多获得1件奖品。",
      `中奖者将于${a}通过Kyaa公告和注册邮箱公布。领取方式将在中奖通知中说明。`,
      "奖品颜色和尺码由各品牌决定。",
      "使用他人账号或传播签到码等不正当参与，可能会被取消中奖资格。",
    ],
    fanpage: "浏览粉丝页", page: "粉丝页", map: "地图", scanHint: "请将展位的二维码对准框内。",
  },
  "zh-Hant": {
    prizes: "獎品", winners: n => `${n}名`, stamps: "簽到印章", code: "簽到碼", codePlaceholder: "4位簽到碼",
    submit: "簽到", scan: "掃描QR碼", close: "關閉", login: "登入後簽到", stamped: "已簽到", waiting: "未簽到",
    brand: "查看品牌", entered: "已參加幸運抽獎",
    wrongCode: n => `簽到碼不正確。還可以輸入${n}次。`, rateLimited: "簽到碼錯誤次數過多，請10分鐘後再試。",
    notOpen: d => `簽到將於${d}開放。`, ended: "簽到已結束。",
    checkedIn: b => `${b} 已簽到`, already: b => `你已在${b}簽到。`, failed: "簽到失敗。", slow: "網路較慢,請重試。", loading: "正在載入你的簽到紀錄…", retry: "重試",
    announce: "中獎公布", announceLine: d => `${d} · Kyaa公告與電子郵件`, notice: "查看公告", terms: "注意事項",
    termLines: (h, a) => [
      "每位登入Kyaa的會員在每個品牌可簽到一次。",
      `僅在快閃店營業時間（${h}）內透過現場簽到碼或QR碼簽到。`,
      "完成全部5個品牌簽到後將自動參加幸運抽獎。每人最多獲得1件獎品。",
      `中獎者將於${a}透過Kyaa公告和註冊電子郵件公布。領取方式將在中獎通知中說明。`,
      "獎品顏色和尺寸由各品牌決定。",
      "使用他人帳號或散播簽到碼等不當參與，可能會被取消中獎資格。",
    ],
    fanpage: "瀏覽粉絲頁", page: "粉絲頁", map: "地圖", scanHint: "請將攤位的QR碼對準框內。",
  },
  es: {
    prizes: "Premios", winners: n => `${n} ${n === 1 ? "ganador" : "ganadores"}`, stamps: "Sellos de asistencia", code: "Código de asistencia", codePlaceholder: "Código de 4 caracteres",
    submit: "Registrar", scan: "Escanear QR", close: "Cerrar", login: "Inicia sesión para registrarte", stamped: "Registrado", waiting: "Pendiente",
    brand: "Ver marca", entered: "Participas en el sorteo",
    wrongCode: n => `El código no coincide. Te quedan ${n} intentos.`, rateLimited: "Demasiados códigos incorrectos. Vuelve a intentarlo en 10 minutos.",
    notOpen: d => `El registro abre el ${d}.`, ended: "El registro ha terminado.",
    checkedIn: b => `Registrado en ${b}`, already: b => `Ya te registraste en ${b}.`, failed: "No se pudo registrar.", slow: "La conexión va lenta. Inténtalo de nuevo.", loading: "Cargando tus registros…", retry: "Reintentar",
    announce: "Anuncio de ganadores", announceLine: d => `${d} · avisos de Kyaa y correo`, notice: "Ver aviso", terms: "Condiciones",
    termLines: (h, a) => [
      "Cada miembro con sesión iniciada en Kyaa puede registrarse una vez por marca.",
      `El registro solo funciona con el código o QR del lugar durante el horario del pop-up (${h}).`,
      "Al registrarte en las cinco marcas participas automáticamente en el sorteo. Cada miembro puede ganar un premio.",
      `Los ganadores se anunciarán el ${a} en los avisos de Kyaa y por correo a la dirección de la cuenta. La forma de entrega se indicará en el aviso.`,
      "El color y la talla de los premios los decide cada marca.",
      "Las participaciones con cuentas ajenas o códigos compartidos pueden ser anuladas.",
    ],
    fanpage: "Ver página de fans", page: "Página de fans", map: "Mapa", scanHint: "Encuadra el código QR del stand.",
  },
  id: {
    prizes: "Hadiah", winners: n => `${n} pemenang`, stamps: "Stempel kehadiran", code: "Kode kehadiran", codePlaceholder: "Kode 4 karakter",
    submit: "Hadir", scan: "Pindai QR", close: "Tutup", login: "Masuk untuk hadir", stamped: "Sudah hadir", waiting: "Belum",
    brand: "Lihat merek", entered: "Sudah ikut undian",
    wrongCode: n => `Kode tidak cocok. Sisa ${n} percobaan.`, rateLimited: "Terlalu banyak kode salah. Coba lagi dalam 10 menit.",
    notOpen: d => `Kehadiran dibuka ${d}.`, ended: "Kehadiran sudah ditutup.",
    checkedIn: b => `Hadir di ${b}`, already: b => `Kamu sudah hadir di ${b}.`, failed: "Gagal mencatat kehadiran.", slow: "Koneksi lambat. Silakan coba lagi.", loading: "Memuat catatan kehadiranmu…", retry: "Coba lagi",
    announce: "Pengumuman pemenang", announceLine: d => `${d} · pengumuman Kyaa dan email`, notice: "Lihat pengumuman", terms: "Ketentuan",
    termLines: (h, a) => [
      "Setiap anggota yang masuk ke Kyaa bisa hadir sekali di setiap merek.",
      `Kehadiran hanya dengan kode atau QR di lokasi selama jam pop-up (${h}).`,
      "Hadir di kelima merek otomatis mengikutkanmu dalam undian. Setiap anggota bisa memenangkan satu hadiah.",
      `Pemenang diumumkan pada ${a} lewat pengumuman Kyaa dan email akun. Cara pengambilan dijelaskan di pemberitahuan pemenang.`,
      "Warna dan ukuran hadiah ditentukan oleh tiap merek.",
      "Partisipasi dengan akun orang lain atau kode yang disebarkan bisa dibatalkan.",
    ],
    fanpage: "Lihat halaman penggemar", page: "Halaman penggemar", map: "Peta", scanHint: "Arahkan kode QR booth ke dalam bingkai.",
  },
  vi: {
    prizes: "Giải thưởng", winners: n => `${n} người`, stamps: "Dấu điểm danh", code: "Mã điểm danh", codePlaceholder: "Mã 4 ký tự",
    submit: "Điểm danh", scan: "Quét QR", close: "Đóng", login: "Đăng nhập để điểm danh", stamped: "Đã điểm danh", waiting: "Chưa",
    brand: "Xem thương hiệu", entered: "Đã tham gia bốc thăm",
    wrongCode: n => `Mã không khớp. Còn ${n} lần thử.`, rateLimited: "Nhập sai quá nhiều lần. Hãy thử lại sau 10 phút.",
    notOpen: d => `Điểm danh mở từ ${d}.`, ended: "Đã hết thời gian điểm danh.",
    checkedIn: b => `Đã điểm danh tại ${b}`, already: b => `Bạn đã điểm danh tại ${b}.`, failed: "Không thể điểm danh.", slow: "Kết nối đang chậm. Vui lòng thử lại.", loading: "Đang tải lịch sử điểm danh của bạn…", retry: "Thử lại",
    announce: "Công bố người trúng", announceLine: d => `${d} · thông báo Kyaa và email`, notice: "Xem thông báo", terms: "Lưu ý",
    termLines: (h, a) => [
      "Mỗi thành viên đã đăng nhập Kyaa được điểm danh một lần ở mỗi thương hiệu.",
      `Chỉ điểm danh bằng mã hoặc QR tại chỗ trong giờ mở cửa pop-up (${h}).`,
      "Điểm danh đủ năm thương hiệu sẽ tự động tham gia bốc thăm. Mỗi thành viên nhận tối đa một giải.",
      `Người trúng sẽ được công bố vào ${a} trên thông báo Kyaa và qua email của tài khoản. Cách nhận giải có trong thông báo trúng.`,
      "Màu và kích cỡ giải thưởng do từng thương hiệu quyết định.",
      "Tham gia bằng tài khoản người khác hoặc chia sẻ mã có thể bị hủy kết quả.",
    ],
    fanpage: "Xem trang fan", page: "Trang fan", map: "Bản đồ", scanHint: "Đưa mã QR của gian hàng vào khung.",
  },
  th: {
    prizes: "ของรางวัล", winners: n => `${n} คน`, stamps: "แสตมป์เช็กอิน", code: "รหัสเช็กอิน", codePlaceholder: "รหัส 4 ตัว",
    submit: "เช็กอิน", scan: "สแกน QR", close: "ปิด", login: "เข้าสู่ระบบเพื่อเช็กอิน", stamped: "เช็กอินแล้ว", waiting: "ยังไม่เช็กอิน",
    brand: "ดูแบรนด์", entered: "เข้าร่วมลักกี้ดรอว์แล้ว",
    wrongCode: n => `รหัสไม่ถูกต้อง ลองได้อีก ${n} ครั้ง`, rateLimited: "ใส่รหัสผิดหลายครั้งเกินไป ลองใหม่ใน 10 นาที",
    notOpen: d => `เช็กอินเปิด ${d}`, ended: "ปิดการเช็กอินแล้ว",
    checkedIn: b => `เช็กอินที่ ${b} แล้ว`, already: b => `คุณเช็กอินที่ ${b} แล้ว`, failed: "เช็กอินไม่สำเร็จ", slow: "การเชื่อมต่อช้า โปรดลองอีกครั้ง", loading: "กำลังโหลดประวัติเช็กอินของคุณ…", retry: "ลองอีกครั้ง",
    announce: "ประกาศผู้โชคดี", announceLine: d => `${d} · ประกาศของ Kyaa และอีเมล`, notice: "ดูประกาศ", terms: "ข้อควรทราบ",
    termLines: (h, a) => [
      "สมาชิกที่เข้าสู่ระบบ Kyaa เช็กอินได้แบรนด์ละ 1 ครั้ง",
      `เช็กอินได้ด้วยรหัสหรือ QR ที่หน้างานในเวลาเปิดป๊อปอัป (${h}) เท่านั้น`,
      "เช็กอินครบทั้ง 5 แบรนด์จะเข้าร่วมลักกี้ดรอว์อัตโนมัติ สมาชิก 1 คนได้รับรางวัล 1 ชิ้น",
      `ประกาศผู้โชคดีวันที่ ${a} ทางประกาศของ Kyaa และอีเมลของบัญชี วิธีรับรางวัลจะแจ้งในประกาศผู้โชคดี`,
      "สีและไซซ์ของรางวัลขึ้นอยู่กับแต่ละแบรนด์",
      "การใช้บัญชีผู้อื่นหรือเผยแพร่รหัสอาจถูกยกเลิกสิทธิ์",
    ],
    fanpage: "ดูแฟนเพจ", page: "แฟนเพจ", map: "แผนที่", scanHint: "วาง QR ของบูธให้อยู่ในกรอบ",
  },
  pt: {
    prizes: "Prêmios", winners: n => `${n} ${n === 1 ? "ganhador" : "ganhadores"}`, stamps: "Selos de presença", code: "Código de presença", codePlaceholder: "Código de 4 caracteres",
    submit: "Registrar", scan: "Ler QR", close: "Fechar", login: "Entre para registrar presença", stamped: "Registrado", waiting: "Pendente",
    brand: "Ver marca", entered: "Você está no sorteio",
    wrongCode: n => `O código não confere. Restam ${n} tentativas.`, rateLimited: "Muitos códigos errados. Tente de novo em 10 minutos.",
    notOpen: d => `O registro abre em ${d}.`, ended: "O registro foi encerrado.",
    checkedIn: b => `Presença registrada em ${b}`, already: b => `Você já registrou presença em ${b}.`, failed: "Não foi possível registrar.", slow: "A conexão está lenta. Tente novamente.", loading: "Carregando suas presenças…", retry: "Tentar novamente",
    announce: "Resultado", announceLine: d => `${d} · avisos da Kyaa e e-mail`, notice: "Ver aviso", terms: "Regras",
    termLines: (h, a) => [
      "Cada membro conectado à Kyaa pode registrar presença uma vez por marca.",
      `O registro só funciona com o código ou QR do local durante o horário do pop-up (${h}).`,
      "Registrar presença nas cinco marcas inscreve você automaticamente no sorteio. Cada membro pode ganhar um prêmio.",
      `Os ganhadores serão anunciados em ${a} nos avisos da Kyaa e por e-mail da conta. A forma de entrega virá no aviso de ganhador.`,
      "Cor e tamanho dos prêmios são definidos por cada marca.",
      "Participações com conta de outra pessoa ou códigos compartilhados podem ser anuladas.",
    ],
    fanpage: "Ver página de fãs", page: "Página de fãs", map: "Mapa", scanHint: "Enquadre o QR do estande.",
  },
  fr: {
    prizes: "Lots", winners: n => `${n} ${n === 1 ? "gagnant" : "gagnants"}`, stamps: "Tampons de présence", code: "Code de présence", codePlaceholder: "Code à 4 caractères",
    submit: "Valider", scan: "Scanner le QR", close: "Fermer", login: "Connectez-vous pour valider", stamped: "Validé", waiting: "À faire",
    brand: "Voir la marque", entered: "Inscrit au tirage",
    wrongCode: n => `Code incorrect. Encore ${n} essai(s).`, rateLimited: "Trop de codes incorrects. Réessayez dans 10 minutes.",
    notOpen: d => `Les validations ouvrent le ${d}.`, ended: "Les validations sont terminées.",
    checkedIn: b => `Présence validée chez ${b}`, already: b => `Vous avez déjà validé chez ${b}.`, failed: "Validation impossible.", slow: "La connexion est lente. Veuillez réessayer.", loading: "Chargement de vos validations…", retry: "Réessayer",
    announce: "Annonce des gagnants", announceLine: d => `${d} · annonces Kyaa et e-mail`, notice: "Voir l’annonce", terms: "Conditions",
    termLines: (h, a) => [
      "Chaque membre connecté à Kyaa peut valider une fois par marque.",
      `La validation se fait uniquement avec le code ou le QR sur place pendant les horaires du pop-up (${h}).`,
      "Valider les cinq marques vous inscrit automatiquement au tirage. Chaque membre peut gagner un lot.",
      `Les gagnants seront annoncés le ${a} dans les annonces Kyaa et par e-mail à l’adresse du compte. Les modalités de remise figureront dans l’annonce.`,
      "La couleur et la taille des lots sont choisies par chaque marque.",
      "Les participations avec le compte d’autrui ou des codes partagés peuvent être annulées.",
    ],
    fanpage: "Voir la page fan", page: "Page fan", map: "Plan", scanHint: "Placez le QR du stand dans le cadre.",
  },
  ru: {
    prizes: "Призы", winners: n => `${n} чел.`, stamps: "Отметки посещения", code: "Код отметки", codePlaceholder: "Код из 4 символов",
    submit: "Отметиться", scan: "Сканировать QR", close: "Закрыть", login: "Войдите, чтобы отметиться", stamped: "Отмечено", waiting: "Не отмечено",
    brand: "О бренде", entered: "Вы участвуете в розыгрыше",
    wrongCode: n => `Код не подходит. Осталось попыток: ${n}.`, rateLimited: "Слишком много неверных кодов. Попробуйте через 10 минут.",
    notOpen: d => `Отметки откроются ${d}.`, ended: "Приём отметок завершён.",
    checkedIn: b => `Отметка в ${b} принята`, already: b => `Вы уже отметились в ${b}.`, failed: "Не удалось отметиться.", slow: "Соединение медленное. Попробуйте ещё раз.", loading: "Загружаем ваши отметки…", retry: "Повторить",
    announce: "Объявление победителей", announceLine: d => `${d} · объявления Kyaa и e-mail`, notice: "Открыть объявление", terms: "Условия",
    termLines: (h, a) => [
      "Каждый участник, вошедший в Kyaa, может отметиться у каждого бренда один раз.",
      `Отметка принимается только по коду или QR на месте в часы работы поп-апа (${h}).`,
      "Отметившись у всех пяти брендов, вы автоматически участвуете в розыгрыше. Один участник может выиграть один приз.",
      `Победителей объявят ${a} в объявлениях Kyaa и по e-mail аккаунта. Способ получения будет указан в сообщении победителю.`,
      "Цвет и размер призов определяет каждый бренд.",
      "Участие с чужого аккаунта или с распространёнными кодами может быть аннулировано.",
    ],
    fanpage: "Страница фанатов", page: "Фан-страница", map: "Карта", scanHint: "Наведите рамку на QR-код стенда.",
  },
  mn: {
    prizes: "Шагнал", winners: n => `${n} хүн`, stamps: "Ирцийн тамга", code: "Ирцийн код", codePlaceholder: "4 тэмдэгт код",
    submit: "Ирц бүртгэх", scan: "QR уншуулах", close: "Хаах", login: "Нэвтэрч ирц бүртгэх", stamped: "Бүртгэгдсэн", waiting: "Бүртгээгүй",
    brand: "Брэнд үзэх", entered: "Азын сугалаанд орсон",
    wrongCode: n => `Код таарахгүй байна. ${n} удаа оролдох боломжтой.`, rateLimited: "Хэт олон удаа буруу код оруулсан. 10 минутын дараа дахин оролдоно уу.",
    notOpen: d => `Ирц ${d}-нд нээгдэнэ.`, ended: "Ирц бүртгэл дууссан.",
    checkedIn: b => `${b} ирц бүртгэгдлээ`, already: b => `${b}-д аль хэдийн бүртгүүлсэн.`, failed: "Ирц бүртгэж чадсангүй.", slow: "Холболт удаан байна. Дахин оролдоно уу.", loading: "Таны ирцийн бүртгэлийг ачаалж байна…", retry: "Дахин оролдох",
    announce: "Ялагч зарлах", announceLine: d => `${d} · Kyaa мэдэгдэл ба имэйл`, notice: "Мэдэгдэл үзэх", terms: "Анхааруулга",
    termLines: (h, a) => [
      "Kyaa-д нэвтэрсэн гишүүн бүр брэнд тус бүрт нэг удаа ирц бүртгүүлнэ.",
      `Ирцийг поп-апын ажлын цагт (${h}) зөвхөн газар дээрх код эсвэл QR-ээр бүртгэнэ.`,
      "Таван брэндийн ирцийг бүгдийг бүртгүүлбэл азын сугалаанд автоматаар орно. Нэг хүн нэг шагнал авна.",
      `Ялагчийг ${a}-нд Kyaa мэдэгдэл болон бүртгэлтэй имэйлээр мэдэгдэнэ. Хүлээн авах арга ялагчийн мэдэгдэлд бичигдэнэ.`,
      "Шагналын өнгө, хэмжээг брэнд тус бүр шийднэ.",
      "Бусдын бүртгэл ашиглах, код тараах зэрэг шударга бус оролцоо хүчингүй болж болно.",
    ],
    fanpage: "Фэн хуудас үзэх", page: "Фэн хуудас", map: "Газрын зураг", scanHint: "Лангууны QR кодыг хүрээнд тааруулна уу.",
  },
};
