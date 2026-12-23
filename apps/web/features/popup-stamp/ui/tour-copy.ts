import type { AppLocale } from "@/i18n/locales";

/** Words of the R4 tour layout (Figma hp29Bk2bYJ9okCeGYpfy6S): section titles, the first-screen gift line, the tree board,
 * the map-app sheet and the reward notes. Numbers come from the tour data. */
export type PopupTourCopy = {
  prizes: string;
  totalWinners: (n: number) => string;
  tour: string;
  howTo: string;
  steps: [string, string, string, string];
  result: string;
  brands: string;
  gift: (stamps: number, kinds: number, winners: number) => string;
  collect: string;
  goalLocked: (stamps: number) => string;
  goalDone: string;
  stampedOn: (date: string) => string;
  notStamped: string;
  naverMap: string;
  kakaoMap: string;
  googleMap: string;
  copyAddress: string;
  copied: string;
  copyFailed: string;
  addressSheet: string;
  officialStore: string;
  ad: string;
  passportHint: (brand: string) => string;
  dailyLimit: string;
  termsOfUse: string;
  termsOfUseLine: string;
  termsLink: string;
};

export const popupTourCopy: Record<AppLocale, PopupTourCopy> = {
  ko: {
    prizes: "럭키드로우 경품", totalWinners: n => `총 ${n}명`, tour: "스탬프 투어", howTo: "참여 방법",
    steps: ["부스 포스터 QR 찍기 · 안 되면 코드 4자리 입력", "처음이면 Kyaa 로그인", "5개 브랜드 도장 모으기", "럭키드로우 자동 응모"],
    result: "당첨 발표 · Kyaa 공지사항과 가입 이메일", brands: "참여 브랜드",
    gift: (s, k, w) => `도장 ${s}개 모으면 럭키드로우 · 경품 ${k}종 ${w}명`, collect: "스탬프 모으기",
    goalLocked: s => `${s}개 모으면 응모`, goalDone: "응모 완료", stampedOn: d => `${d} 출석`, notStamped: "미출석",
    naverMap: "네이버 지도", kakaoMap: "카카오맵", googleMap: "Google 지도", copyAddress: "주소 복사", copied: "주소를 복사했어요.", copyFailed: "주소를 복사하지 못했어요.",
    addressSheet: "지도 앱으로 열기", officialStore: "공식 스토어", ad: "AD",
    passportHint: b => `${b} 패스포트가 있으면 포인트도 받아요.`, dailyLimit: "오늘 받을 수 있는 포인트를 다 받았어요.",
    termsOfUse: "이용약관", termsOfUseLine: "이 이벤트는 Kyaa 이용약관과 개인정보 처리방침을 따라요.", termsLink: "Kyaa 이용약관",
  },
  en: {
    prizes: "Lucky draw prizes", totalWinners: n => `${n} winners`, tour: "Stamp tour", howTo: "How to join",
    steps: ["Scan the booth poster QR, or type its 4-character code", "First time? Log in to Kyaa", "Collect the stamps of all 5 brands", "You enter the lucky draw automatically"],
    result: "Winners · Kyaa notices and your account email", brands: "Brands",
    gift: (s, k, w) => `Collect ${s} stamps · Lucky Draw for ${w} winners`, collect: "Collect stamps",
    goalLocked: s => `Collect all ${s} to enter`, goalDone: "Entered", stampedOn: d => `Checked in ${d}`, notStamped: "Not yet",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "Copy address", copied: "Address copied.", copyFailed: "Couldn’t copy the address.",
    addressSheet: "Open in a map app", officialStore: "Official store", ad: "AD",
    passportHint: b => `Members with a ${b} passport also get points.`, dailyLimit: "You’ve reached today’s points for this.",
    termsOfUse: "Terms of use", termsOfUseLine: "This event follows the Kyaa terms of use and privacy policy.", termsLink: "Kyaa terms",
  },
  ja: {
    prizes: "ラッキードロー賞品", totalWinners: n => `計${n}名`, tour: "スタンプツアー", howTo: "参加方法",
    steps: ["ブランドブースのQRを撮影、または4文字のコードを入力", "ポップアップ会場でKyaaにログイン", "5ブランドのスタンプを集める", "ラッキードローに自動応募"],
    result: "当選発表 · Kyaaのお知らせと登録メール", brands: "参加ブランド",
    gift: (s, k, w) => `スタンプ${s}個でラッキードロー · 賞品${k}種${w}名`, collect: "スタンプを集める",
    goalLocked: s => `${s}個集めると応募`, goalDone: "応募済み", stampedOn: d => `${d} 出席`, notStamped: "未出席",
    naverMap: "NAVERマップ", kakaoMap: "カカオマップ", googleMap: "Googleマップ", copyAddress: "住所をコピー", copied: "住所をコピーしました。", copyFailed: "住所をコピーできませんでした。",
    addressSheet: "地図アプリで開く", officialStore: "公式ストア", ad: "AD",
    passportHint: b => `${b}のパスポートがあるとポイントももらえます。`, dailyLimit: "今日もらえるポイントはすべてもらいました。",
    termsOfUse: "利用規約", termsOfUseLine: "このイベントはKyaaの利用規約とプライバシーポリシーに従います。", termsLink: "Kyaa利用規約",
  },
  "zh-Hans": {
    prizes: "幸运抽奖奖品", totalWinners: n => `共${n}名`, tour: "印章之旅", howTo: "参与方式",
    steps: ["扫描品牌展位二维码或输入4位代码", "在快闪现场登录 Kyaa", "集齐5个品牌的印章", "自动参加幸运抽奖"],
    result: "公布中奖 · Kyaa 公告和注册邮箱", brands: "参与品牌",
    gift: (s, k, w) => `集齐${s}个印章参加幸运抽奖 · ${k}种奖品${w}名`, collect: "去集印章",
    goalLocked: s => `集齐${s}个即可参加`, goalDone: "已参加", stampedOn: d => `${d} 签到`, notStamped: "未签到",
    naverMap: "Naver 地图", kakaoMap: "Kakao 地图", googleMap: "Google 地图", copyAddress: "复制地址", copied: "地址已复制。", copyFailed: "无法复制地址。",
    addressSheet: "用地图应用打开", officialStore: "官方商店", ad: "AD",
    passportHint: b => `持有${b}护照的会员还能获得积分。`, dailyLimit: "今天可获得的积分已领完。",
    termsOfUse: "使用条款", termsOfUseLine: "本活动遵循 Kyaa 使用条款和隐私政策。", termsLink: "Kyaa 使用条款",
  },
  "zh-Hant": {
    prizes: "幸運抽獎獎品", totalWinners: n => `共${n}名`, tour: "印章之旅", howTo: "參與方式",
    steps: ["掃描品牌攤位 QR 或輸入4位代碼", "在快閃現場登入 Kyaa", "集滿5個品牌的印章", "自動參加幸運抽獎"],
    result: "公布中獎 · Kyaa 公告與註冊信箱", brands: "參與品牌",
    gift: (s, k, w) => `集滿${s}個印章參加幸運抽獎 · ${k}種獎品${w}名`, collect: "去集印章",
    goalLocked: s => `集滿${s}個即可參加`, goalDone: "已參加", stampedOn: d => `${d} 簽到`, notStamped: "未簽到",
    naverMap: "Naver 地圖", kakaoMap: "Kakao 地圖", googleMap: "Google 地圖", copyAddress: "複製地址", copied: "已複製地址。", copyFailed: "無法複製地址。",
    addressSheet: "用地圖應用程式開啟", officialStore: "官方商店", ad: "AD",
    passportHint: b => `持有${b}護照的會員也能獲得點數。`, dailyLimit: "今天可獲得的點數已領完。",
    termsOfUse: "使用條款", termsOfUseLine: "本活動依循 Kyaa 使用條款與隱私權政策。", termsLink: "Kyaa 使用條款",
  },
  es: {
    prizes: "Premios del sorteo", totalWinners: n => `${n} ganadores`, tour: "Ruta de sellos", howTo: "Cómo participar",
    steps: ["Escanea el QR del stand o escribe su código de 4 caracteres", "Inicia sesión en Kyaa en el pop-up", "Reúne los sellos de las 5 marcas", "Entras al sorteo automáticamente"],
    result: "Ganadores · avisos de Kyaa y el correo de tu cuenta", brands: "Marcas",
    gift: (s, k, w) => `Reúne ${s} sellos · sorteo para ${w} ganadores`, collect: "Reunir sellos",
    goalLocked: s => `Reúne los ${s} para participar`, goalDone: "Participando", stampedOn: d => `Registrado ${d}`, notStamped: "Pendiente",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "Copiar dirección", copied: "Dirección copiada.", copyFailed: "No se pudo copiar la dirección.",
    addressSheet: "Abrir en una app de mapas", officialStore: "Tienda oficial", ad: "AD",
    passportHint: b => `Los miembros con pasaporte de ${b} también reciben puntos.`, dailyLimit: "Ya recibiste los puntos de hoy por esto.",
    termsOfUse: "Términos de uso", termsOfUseLine: "Este evento sigue los términos de uso y la política de privacidad de Kyaa.", termsLink: "Términos de Kyaa",
  },
  id: {
    prizes: "Hadiah undian", totalWinners: n => `${n} pemenang`, tour: "Tur stempel", howTo: "Cara ikut",
    steps: ["Pindai QR booth atau ketik kode 4 karakter", "Masuk ke Kyaa di lokasi pop-up", "Kumpulkan stempel 5 merek", "Otomatis ikut undian"],
    result: "Pengumuman · pemberitahuan Kyaa dan email akun", brands: "Merek",
    gift: (s, k, w) => `Kumpulkan ${s} stempel · undian untuk ${w} pemenang`, collect: "Kumpulkan stempel",
    goalLocked: s => `Kumpulkan ${s} untuk ikut`, goalDone: "Sudah ikut", stampedOn: d => `Hadir ${d}`, notStamped: "Belum",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "Salin alamat", copied: "Alamat disalin.", copyFailed: "Alamat tidak dapat disalin.",
    addressSheet: "Buka di aplikasi peta", officialStore: "Toko resmi", ad: "AD",
    passportHint: b => `Anggota dengan paspor ${b} juga mendapat poin.`, dailyLimit: "Poin hari ini untuk ini sudah habis.",
    termsOfUse: "Ketentuan penggunaan", termsOfUseLine: "Acara ini mengikuti ketentuan penggunaan dan kebijakan privasi Kyaa.", termsLink: "Ketentuan Kyaa",
  },
  vi: {
    prizes: "Giải thưởng bốc thăm", totalWinners: n => `${n} người trúng`, tour: "Hành trình con dấu", howTo: "Cách tham gia",
    steps: ["Quét QR ở gian hàng hoặc nhập mã 4 ký tự", "Đăng nhập Kyaa tại pop-up", "Thu thập con dấu của 5 thương hiệu", "Tự động tham gia bốc thăm"],
    result: "Công bố · thông báo Kyaa và email tài khoản", brands: "Thương hiệu",
    gift: (s, k, w) => `Đủ ${s} con dấu · bốc thăm cho ${w} người`, collect: "Thu thập con dấu",
    goalLocked: s => `Đủ ${s} để tham gia`, goalDone: "Đã tham gia", stampedOn: d => `Điểm danh ${d}`, notStamped: "Chưa",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "Sao chép địa chỉ", copied: "Đã sao chép địa chỉ.", copyFailed: "Không thể sao chép địa chỉ.",
    addressSheet: "Mở bằng ứng dụng bản đồ", officialStore: "Cửa hàng chính thức", ad: "AD",
    passportHint: b => `Thành viên có hộ chiếu ${b} cũng nhận điểm.`, dailyLimit: "Bạn đã nhận hết điểm hôm nay cho việc này.",
    termsOfUse: "Điều khoản sử dụng", termsOfUseLine: "Sự kiện tuân theo điều khoản sử dụng và chính sách quyền riêng tư của Kyaa.", termsLink: "Điều khoản Kyaa",
  },
  th: {
    prizes: "ของรางวัลลัคกี้ดรอว์", totalWinners: n => `รวม ${n} คน`, tour: "สแตมป์ทัวร์", howTo: "วิธีร่วมสนุก",
    steps: ["สแกน QR ที่บูธหรือพิมพ์รหัส 4 ตัว", "เข้าสู่ระบบ Kyaa ที่ป๊อปอัป", "สะสมแสตมป์ครบ 5 แบรนด์", "ร่วมลุ้นลัคกี้ดรอว์อัตโนมัติ"],
    result: "ประกาศผล · ประกาศของ Kyaa และอีเมลบัญชี", brands: "แบรนด์ที่ร่วม",
    gift: (s, k, w) => `สะสม ${s} แสตมป์ · ลัคกี้ดรอว์ ${w} คน`, collect: "สะสมแสตมป์",
    goalLocked: s => `สะสมครบ ${s} เพื่อร่วมลุ้น`, goalDone: "ร่วมลุ้นแล้ว", stampedOn: d => `เช็กอิน ${d}`, notStamped: "ยังไม่ได้",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "คัดลอกที่อยู่", copied: "คัดลอกที่อยู่แล้ว", copyFailed: "คัดลอกที่อยู่ไม่ได้",
    addressSheet: "เปิดในแอปแผนที่", officialStore: "ร้านทางการ", ad: "AD",
    passportHint: b => `สมาชิกที่มีพาสปอร์ต ${b} ได้รับพอยต์ด้วย`, dailyLimit: "วันนี้รับพอยต์สำหรับสิ่งนี้ครบแล้ว",
    termsOfUse: "ข้อกำหนดการใช้งาน", termsOfUseLine: "กิจกรรมนี้เป็นไปตามข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัวของ Kyaa", termsLink: "ข้อกำหนดของ Kyaa",
  },
  pt: {
    prizes: "Prêmios do sorteio", totalWinners: n => `${n} ganhadores`, tour: "Rota de carimbos", howTo: "Como participar",
    steps: ["Escaneie o QR do estande ou digite o código de 4 caracteres", "Entre no Kyaa no pop-up", "Junte os carimbos das 5 marcas", "Você entra no sorteio automaticamente"],
    result: "Ganhadores · avisos do Kyaa e e-mail da conta", brands: "Marcas",
    gift: (s, k, w) => `Junte ${s} carimbos · sorteio para ${w} ganhadores`, collect: "Juntar carimbos",
    goalLocked: s => `Junte os ${s} para participar`, goalDone: "Participando", stampedOn: d => `Presença ${d}`, notStamped: "Pendente",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "Copiar endereço", copied: "Endereço copiado.", copyFailed: "Não foi possível copiar o endereço.",
    addressSheet: "Abrir em um app de mapas", officialStore: "Loja oficial", ad: "AD",
    passportHint: b => `Membros com passaporte ${b} também ganham pontos.`, dailyLimit: "Você já recebeu os pontos de hoje por isso.",
    termsOfUse: "Termos de uso", termsOfUseLine: "Este evento segue os termos de uso e a política de privacidade do Kyaa.", termsLink: "Termos do Kyaa",
  },
  fr: {
    prizes: "Lots du tirage", totalWinners: n => `${n} gagnants`, tour: "Parcours de tampons", howTo: "Comment participer",
    steps: ["Scannez le QR du stand ou saisissez son code à 4 caractères", "Connectez-vous à Kyaa sur place", "Récoltez les tampons des 5 marques", "Vous participez au tirage automatiquement"],
    result: "Gagnants · annonces Kyaa et e-mail du compte", brands: "Marques",
    gift: (s, k, w) => `${s} tampons · tirage pour ${w} gagnants`, collect: "Récolter les tampons",
    goalLocked: s => `Les ${s} pour participer`, goalDone: "Inscrit", stampedOn: d => `Présent ${d}`, notStamped: "Pas encore",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "Copier l’adresse", copied: "Adresse copiée.", copyFailed: "Impossible de copier l’adresse.",
    addressSheet: "Ouvrir dans une app de cartes", officialStore: "Boutique officielle", ad: "AD",
    passportHint: b => `Les membres avec un passeport ${b} gagnent aussi des points.`, dailyLimit: "Vous avez déjà reçu les points du jour pour cela.",
    termsOfUse: "Conditions d’utilisation", termsOfUseLine: "Cet événement suit les conditions d’utilisation et la politique de confidentialité de Kyaa.", termsLink: "Conditions Kyaa",
  },
  ru: {
    prizes: "Призы розыгрыша", totalWinners: n => `${n} победителей`, tour: "Тур со штампами", howTo: "Как участвовать",
    steps: ["Отсканируйте QR стенда или введите код из 4 символов", "Войдите в Kyaa на поп-апе", "Соберите штампы 5 брендов", "Участие в розыгрыше — автоматически"],
    result: "Итоги · объявления Kyaa и почта аккаунта", brands: "Бренды",
    gift: (s, k, w) => `${s} штампов · розыгрыш для ${w} победителей`, collect: "Собрать штампы",
    goalLocked: s => `Соберите все ${s}`, goalDone: "Вы участвуете", stampedOn: d => `Отметка ${d}`, notStamped: "Ещё нет",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Карты", copyAddress: "Скопировать адрес", copied: "Адрес скопирован.", copyFailed: "Не удалось скопировать адрес.",
    addressSheet: "Открыть в картах", officialStore: "Официальный магазин", ad: "AD",
    passportHint: b => `Участники с паспортом ${b} также получают баллы.`, dailyLimit: "Сегодняшние баллы за это уже получены.",
    termsOfUse: "Условия использования", termsOfUseLine: "Событие проходит по условиям использования и политике конфиденциальности Kyaa.", termsLink: "Условия Kyaa",
  },
  mn: {
    prizes: "Азын сугалааны шагнал", totalWinners: n => `Нийт ${n}`, tour: "Тамганы аялал", howTo: "Оролцох арга",
    steps: ["Лангууны QR уншуулах эсвэл 4 тэмдэгт код оруулах", "Поп-ап дээр Kyaa-д нэвтрэх", "5 брэндийн тамга цуглуулах", "Сугалаанд автоматаар орох"],
    result: "Ялагч · Kyaa мэдэгдэл ба бүртгэлийн имэйл", brands: "Брэндүүд",
    gift: (s, k, w) => `${s} тамга цуглуул · ${w} хүнд сугалаа`, collect: "Тамга цуглуулах",
    goalLocked: s => `${s}-ыг цуглуулж оролцох`, goalDone: "Оролцсон", stampedOn: d => `${d} ирсэн`, notStamped: "Хараахан үгүй",
    naverMap: "Naver Map", kakaoMap: "KakaoMap", googleMap: "Google Maps", copyAddress: "Хаяг хуулах", copied: "Хаяг хуулсан.", copyFailed: "Хаяг хуулж чадсангүй.",
    addressSheet: "Газрын зургийн апп-аар нээх", officialStore: "Албан ёсны дэлгүүр", ad: "AD",
    passportHint: b => `${b} паспорттой гишүүд оноо бас авна.`, dailyLimit: "Өнөөдрийн оноог аль хэдийн авсан.",
    termsOfUse: "Үйлчилгээний нөхцөл", termsOfUseLine: "Энэ арга хэмжээ Kyaa-ийн үйлчилгээний нөхцөл, нууцлалын бодлогыг баримтална.", termsLink: "Kyaa нөхцөл",
  },
};
