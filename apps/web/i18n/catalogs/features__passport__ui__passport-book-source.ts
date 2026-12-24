import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "entryReviewHelp": {
    "ja": "クリエイターに関する問題を解くとファン認証が完了します。合格するとパスポートを受け取り、このファンページですぐに投稿やコメント、フリートークルームへの参加ができます。",
    "zh-Hans": "回答有关创作者的问题即可完成粉丝认证。通过后将获得护照，并可立即在此粉丝页发帖、评论和进入自由交流室。",
    "zh-Hant": "回答有關創作者的問題即可完成粉絲認證。通過後將獲得護照，並可立即在此粉絲頁發文、留言和進入自由交流室。",
    "es": "Responde preguntas sobre el creador para verificarte como fan. Al aprobar recibes un pasaporte y ya puedes publicar, comentar y entrar en la sala abierta de esta página de fans.",
    "id": "Jawab pertanyaan tentang kreator untuk verifikasi sebagai penggemar. Jika lulus, kamu mendapat Paspor dan langsung bisa menulis, berkomentar, dan masuk ke ruang obrolan terbuka di halaman penggemar ini.",
    "vi": "Trả lời câu hỏi về nhà sáng tạo để xác minh là fan. Khi đạt, bạn nhận Hộ chiếu và có thể đăng bài, bình luận, vào phòng trò chuyện mở của trang fan này ngay.",
    "th": "ตอบคำถามเกี่ยวกับครีเอเตอร์เพื่อยืนยันว่าเป็นแฟน เมื่อผ่านแล้วจะได้รับพาสปอร์ต และโพสต์ คอมเมนต์ และเข้าห้องแชตเปิดของแฟนเพจนี้ได้ทันที",
    "pt": "Responda perguntas sobre o criador para se verificar como fã. Ao passar, você recebe um Passaporte e já pode publicar, comentar e entrar na sala aberta desta página de fãs.",
    "fr": "Répondez à des questions sur le créateur pour être vérifié comme fan. Une fois réussi, vous recevez un passeport et pouvez publier, commenter et rejoindre le salon libre de cette page de fans.",
    "ru": "Ответьте на вопросы об авторе, чтобы подтвердить, что вы фанат. После этого вы получите паспорт и сразу сможете писать посты и комментарии и заходить в открытый чат этой фан-страницы."
  },
  "missionGo": {
    "ja": "ミッションへ",
    "zh-Hans": "去完成任务",
    "zh-Hant": "前往任務",
    "es": "Ir a la misión",
    "id": "Buka misi",
    "vi": "Đến nhiệm vụ",
    "th": "ไปที่ภารกิจ",
    "pt": "Ir para a missão",
    "fr": "Aller à la mission",
    "ru": "Перейти к заданию"
  },
  "helpClose": {
    "ja": "閉じる",
    "zh-Hans": "关闭",
    "zh-Hant": "關閉",
    "es": "Cerrar",
    "id": "Tutup",
    "vi": "Đóng",
    "th": "ปิด",
    "pt": "Fechar",
    "fr": "Fermer",
    "ru": "Закрыть"
  },
  "missionOnboardTitle": {
    "ja": "ミッションを押すとすぐに始められます",
    "zh-Hans": "点击任务即可立即开始",
    "zh-Hant": "點擊任務即可立即開始",
    "es": "Toca una misión para hacerla ahora",
    "id": "Ketuk misi untuk langsung mengerjakannya",
    "vi": "Nhấn vào nhiệm vụ để làm ngay",
    "th": "แตะภารกิจเพื่อทำได้ทันที",
    "pt": "Toque em uma missão para fazê-la agora",
    "fr": "Touchez une mission pour la faire tout de suite",
    "ru": "Нажмите на миссию, чтобы сразу её выполнить"
  },
  "missionOnboardConfirm": {
    "ja": "OK",
    "zh-Hans": "知道了",
    "zh-Hant": "知道了",
    "es": "Entendido",
    "id": "Mengerti",
    "vi": "Đã hiểu",
    "th": "เข้าใจแล้ว",
    "pt": "Entendi",
    "fr": "Compris",
    "ru": "Понятно"
  },
  "switcherLabel": {
    "ja": "推しのパスポート",
    "zh-Hans": "我喜爱的创作者护照",
    "zh-Hant": "我喜愛的創作者護照",
    "es": "Pasaportes de mis favoritos",
    "id": "Paspor favorit saya",
    "vi": "Hộ chiếu của thần tượng tôi",
    "th": "พาสปอร์ตของคนโปรด",
    "pt": "Passaportes dos meus favoritos",
    "fr": "Passeports de mes favoris",
    "ru": "Паспорта моих любимых авторов"
  },
  "noNickname": {
    "ja": "ニックネームなし",
    "zh-Hans": "没有昵称",
    "zh-Hant": "沒有暱稱",
    "es": "Sin apodo",
    "id": "Tanpa nama panggilan",
    "vi": "Chưa có biệt danh",
    "th": "ไม่มีชื่อเล่น",
    "pt": "Sem apelido",
    "fr": "Sans pseudo",
    "ru": "Без никнейма"
  },
  "communityHistory": {
    "ja": "スタンプ集めの記録を見る",
    "zh-Hans": "查看集章记录",
    "zh-Hant": "查看集章紀錄",
    "es": "Ver sellos coleccionados",
    "id": "Lihat stempel yang terkumpul",
    "vi": "Xem dấu đã sưu tầm",
    "th": "ดูตราประทับที่สะสม",
    "pt": "Ver carimbos coletados",
    "fr": "Voir les tampons collectés",
    "ru": "Смотреть собранные штампы"
  },
  "tierJourneyTitle": {
    "ja": "私と{0}",
    "zh-Hans": "我和{0}",
    "zh-Hant": "我和{0}",
    "es": "Tú y {0}",
    "id": "Kamu dan {0}",
    "vi": "Bạn và {0}",
    "th": "คุณกับ {0}",
    "pt": "Você e {0}",
    "fr": "Vous et {0}",
    "ru": "Вы и {0}"
  },
  "tierNow": {
    "ja": "私のファン等級：{0}",
    "zh-Hans": "我的粉丝等级：{0}",
    "zh-Hant": "我的粉絲等級：{0}",
    "es": "Mi nivel de fan: {0}",
    "id": "Tingkat fan saya: {0}",
    "vi": "Hạng fan của tôi: {0}",
    "th": "ระดับแฟนของฉัน: {0}",
    "pt": "Meu nível de fã: {0}",
    "fr": "Mon niveau de fan : {0}",
    "ru": "Мой уровень фаната: {0}"
  },
  "tierToNextStamps": {
    "ja": "{0}までスタンプあと{1}個",
    "zh-Hans": "距{0}还差{1}个印章",
    "zh-Hant": "距{0}還差{1}個印章",
    "es": "Sellos para {0}: {1}",
    "id": "Stempel menuju {0}: {1}",
    "vi": "Còn {1} con dấu nữa để lên {0}",
    "th": "อีก {1} ตราประทับถึง {0}",
    "pt": "Selos para {0}: {1}",
    "fr": "Tampons avant {0} : {1}",
    "ru": "Штампов до уровня {0}: {1}"
  },
  "tierToNext": {
    "ja": "{0}まで{1}点",
    "zh-Hans": "距{0}还差{1}分",
    "zh-Hant": "距{0}還差{1}分",
    "es": "{1} pts para {0}",
    "id": "{1} poin lagi ke {0}",
    "vi": "Còn {1} điểm đến {0}",
    "th": "อีก {1} คะแนนถึง {0}",
    "pt": "{1} pts para {0}",
    "fr": "{1} pts avant {0}",
    "ru": "До {0}: {1} б."
  },
  "pagePrev": {
    "ja": "前のページ",
    "zh-Hans": "上一页",
    "zh-Hant": "上一頁",
    "es": "Página anterior",
    "id": "Halaman sebelumnya",
    "vi": "Trang trước",
    "th": "หน้าก่อนหน้า",
    "pt": "Página anterior",
    "fr": "Page précédente",
    "ru": "Предыдущая страница"
  },
  "pageNext": {
    "ja": "次のページ",
    "zh-Hans": "下一页",
    "zh-Hant": "下一頁",
    "es": "Página siguiente",
    "id": "Halaman berikutnya",
    "vi": "Trang sau",
    "th": "หน้าถัดไป",
    "pt": "Próxima página",
    "fr": "Page suivante",
    "ru": "Следующая страница"
  },
  "quizPassedHelper": {
    "ja": "最初のスタンプがパスポートに押されました。",
    "zh-Hans": "第一枚印章已盖在护照上。",
    "zh-Hant": "第一枚印章已蓋在護照上。",
    "es": "Tu primer sello ya está en tu pasaporte.",
    "id": "Stempel pertamamu sudah ada di paspor.",
    "vi": "Con dấu đầu tiên đã có trong hộ chiếu của bạn.",
    "th": "ตราประทับแรกอยู่ในพาสปอร์ตของคุณแล้ว",
    "pt": "Seu primeiro carimbo já está no passaporte.",
    "fr": "Votre premier tampon est dans votre passeport.",
    "ru": "Первый штамп уже в вашем паспорте."
  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__passport__ui__passport-book-source") : messagesSource;
