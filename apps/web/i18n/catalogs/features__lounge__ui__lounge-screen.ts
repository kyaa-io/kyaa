import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "m5657645cf243": {
    "ja": "いいね{0}件",
    "zh-Hans": "{0}个赞",
    "zh-Hant": "{0}個贊",
    "es": "{0} Me gusta",
    "id": "{0} suka",
    "vi": "{0} lượt thích",
    "th": "ถูกใจ {0} ครั้ง",
    "pt": "{0} curtidas",
    "fr": "{0} J’aime",
    ru: "{0} нравится"

  },
  "m99d64e60b7ef": {
    "ja": "いいね数を再読み込み",
    "zh-Hans": "重试点赞数",
    "zh-Hant": "重試按讚數",
    "es": "Reintentar cargar los Me gusta",
    "id": "Coba muat jumlah suka lagi",
    "vi": "Thử tải lại số lượt thích",
    "th": "ลองโหลดจำนวนถูกใจอีกครั้ง",
    "pt": "Tentar carregar as curtidas novamente",
    "fr": "Réessayer de charger le nombre de J’aime",
    ru: "Повторить попытку подсчета лайков"

  },
  "m6f601ca7a00c": {
    "ja": "いいねを読み込み中",
    "zh-Hans": "正在加载点赞",
    "zh-Hant": "正在載入按讚",
    "es": "Cargando los Me gusta",
    "id": "Memuat jumlah suka",
    "vi": "Đang tải lượt thích",
    "th": "กำลังโหลดจำนวนถูกใจ",
    "pt": "Carregando curtidas",
    "fr": "Chargement des J’aime",
    ru: "Загрузка лайков"

  },
  "mc89f671b2f93": {
    "ja": "ファンラウンジ",
    "zh-Hans": "粉丝休息室",
    "zh-Hant": "粉絲休息室",
    "es": "Sala de fans",
    "id": "Ruang penggemar",
    "vi": "Phòng trò chuyện của fan",
    "th": "ห้องพูดคุยของแฟนๆ",
    "pt": "Espaço dos fãs",
    "fr": "Salon des fans",
    ru: "Фан-зона"

  },
  "meca8345827ea": {
    "ja": "会話を読み込めませんでした。",
    "zh-Hans": "无法加载对话。",
    "zh-Hant": "無法載入對話。",
    "es": "No se pudo cargar la conversación.",
    "id": "Percakapan tidak dapat dimuat.",
    "vi": "Không thể tải cuộc trò chuyện.",
    "th": "โหลดบทสนทนาไม่ได้",
    "pt": "Não foi possível carregar a conversa.",
    "fr": "Impossible de charger la conversation.",
    ru: "Не удалось загрузить разговор."

  },
  "mc000aa33771d": {
    "ja": "会話を読み込み中です。",
    "zh-Hans": "正在加载对话。",
    "zh-Hant": "正在載入對話。",
    "es": "Cargando la conversación.",
    "id": "Memuat percakapan.",
    "vi": "Đang tải cuộc trò chuyện.",
    "th": "กำลังโหลดบทสนทนา",
    "pt": "Carregando a conversa.",
    "fr": "Chargement de la conversation.",
    ru: "Загрузка беседы."

  },
  "mc9a96599603e": {
    "ja": "再試行",
    "zh-Hans": "重试",
    "zh-Hant": "重試",
    "es": "Reintentar",
    "id": "Coba lagi",
    "vi": "Thử lại",
    "th": "ลองอีกครั้ง",
    "pt": "Tentar novamente",
    "fr": "Réessayer",
    ru: "Повторить попытку"

  },
  "m756ef6db984e": {
    "ja": "会話に参加",
    "zh-Hans": "加入对话",
    "zh-Hant": "加入對話",
    "es": "Unirse a la conversación",
    "id": "Gabung percakapan",
    "vi": "Tham gia trò chuyện",
    "th": "ร่วมพูดคุย",
    "pt": "Participar da conversa",
    "fr": "Rejoindre la conversation",
    ru: "Присоединяйтесь к обсуждению"

  },
  "m74b85316a131": {
    "ja": "しばらくしてからもう一度お試しください。",
    "zh-Hans": "请稍等片刻后重试。",
    "zh-Hant": "請稍等片刻後重試。",
    "es": "Espera un momento antes de volver a intentarlo.",
    "id": "Tunggu sebentar sebelum mencoba lagi.",
    "vi": "Vui lòng đợi một lát trước khi thử lại.",
    "th": "โปรดรอสักครู่ก่อนลองอีกครั้ง",
    "pt": "Aguarde um momento antes de tentar novamente.",
    "fr": "Veuillez patienter un instant avant de réessayer.",
    ru: "Пожалуйста, подождите немного, прежде чем повторить попытку."

  },
  "mcc2cc023310f": {
    "ja": "保存できませんでした。メッセージを確認して、もう一度お試しください。",
    "zh-Hans": "无法保存。请查看消息后重试。",
    "zh-Hant": "無法儲存。請查看訊息後重試。",
    "es": "No se pudo guardar. Revisa tu mensaje e inténtalo de nuevo.",
    "id": "Tidak dapat menyimpan. Periksa pesanmu dan coba lagi.",
    "vi": "Không thể lưu. Kiểm tra tin nhắn rồi thử lại.",
    "th": "บันทึกไม่ได้ ตรวจสอบข้อความแล้วลองอีกครั้ง",
    "pt": "Não foi possível salvar. Confira sua mensagem e tente novamente.",
    "fr": "Impossible d’enregistrer. Vérifiez votre message et réessayez.",
    ru: "Не удалось сохранить. Проверьте сообщение и попробуйте снова."

  },
  "m02088790151e": {
    "ja": "接続を確認して、もう一度お試しください。",
    "zh-Hans": "请检查网络连接后重试。",
    "zh-Hant": "請檢查網路連接後重試。",
    "es": "Comprueba tu conexión e inténtalo de nuevo.",
    "id": "Periksa koneksi Anda dan coba lagi.",
    "vi": "Kiểm tra kết nối và thử lại.",
    "th": "ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง",
    "pt": "Confira sua conexão e tente novamente.",
    "fr": "Vérifiez votre connexion et réessayez.",
    ru: "Проверьте подключение и попробуйте снова."

  },
  "me7ffa5b0712f": {
    "ja": "ファンページ",
    "zh-Hans": "粉丝页面",
    "zh-Hant": "粉絲頁面",
    "es": "Página de fans",
    "id": "Halaman penggemar",
    "vi": "Trang fan",
    "th": "แฟนเพจ",
    "pt": "Página de fãs",
    "fr": "Page de fans",
    ru: "Фан-страница"

  },
  "m6286803fb9b7": {
    "ja": "お知らせとコメント",
    "zh-Hans": "公告与评论",
    "zh-Hant": "公告與評論",
    "es": "Avisos y comentarios",
    "id": "Pengumuman & komentar",
    "vi": "Thông báo và bình luận",
    "th": "ประกาศและความคิดเห็น",
    "pt": "Avisos e comentários",
    "fr": "Annonces et commentaires",
    ru: "Объявления и комментарии"

  },
  "m6f20b8d887ff": {
    "ja": "ファンの会話",
    "zh-Hans": "粉丝对话",
    "zh-Hant": "粉絲對話",
    "es": "Conversación entre fans",
    "id": "Percakapan penggemar",
    "vi": "Cuộc trò chuyện của fan",
    "th": "บทสนทนาของแฟนๆ",
    "pt": "Conversa entre fãs",
    "fr": "Conversation entre fans",
    ru: "Разговор с фанатами"

  },
  "m0787f991d640": {
    "ja": "ファンページに戻る",
    "zh-Hans": "返回粉丝页面",
    "zh-Hant": "返回粉絲頁面",
    "es": "Volver a la página de fans",
    "id": "Kembali ke halaman penggemar",
    "vi": "Quay lại trang người hâm mộ",
    "th": "กลับไปที่แฟนเพจ",
    "pt": "Voltar à página de fãs",
    "fr": "Retour à la page de fans",
    ru: "Вернуться на страницу для фанатов"

  },
  "m81c5525b0a15": {
    "ja": "{0}ラウンジ",
    "zh-Hans": "{0}休息室",
    "zh-Hant": "{0}休息室",
    "es": "Sala de {0}",
    "id": "Ruang {0}",
    "vi": "Phòng trò chuyện {0}",
    "th": "ห้องพูดคุย {0}",
    "pt": "Espaço de {0}",
    "fr": "Salon de {0}",
    ru: "{0} лаунж"

  },
  "m1047c5f9ba14": {
    "ja": "お知らせ",
    "zh-Hans": "公告",
    "zh-Hant": "公告",
    "es": "Avisos",
    "id": "Pengumuman",
    "vi": "Thông báo",
    "th": "ประกาศ",
    "pt": "Avisos",
    "fr": "Annonces",
    ru: "Уведомления"

  },
  "m46307e748419": {
    "ja": "ファンになった最初のきっかけは？",
    "zh-Hans": "最初是什么让您成为粉丝？",
    "zh-Hant": "最初是什麼讓您成為粉絲？",
    "es": "¿Qué te hizo fan al principio?",
    "id": "Apa yang pertama kali membuatmu menjadi penggemar?",
    "vi": "Điều gì đầu tiên khiến bạn trở thành fan?",
    "th": "อะไรคือสิ่งแรกที่ทำให้คุณเป็นแฟน?",
    "pt": "O que fez você virar fã no começo?",
    "fr": "Qu’est-ce qui vous a d’abord donné envie de devenir fan ?",
    ru: "Что изначально привлекло вас в качестве поклонника?"

  },
  "mf04631f9b16c": {
    "ja": "ラウンジのメッセージ",
    "zh-Hans": "休息室消息",
    "zh-Hant": "休息室訊息",
    "es": "Mensajes de la sala",
    "id": "Pesan ruang penggemar",
    "vi": "Tin nhắn trong phòng",
    "th": "ข้อความในห้องพูดคุย",
    "pt": "Mensagens do espaço",
    "fr": "Messages du salon",
    ru: "Сообщения из гостиной"

  },
  "m1e879a476c4d": {
    "ja": "過去のメッセージ",
    "zh-Hans": "较早的消息",
    "zh-Hant": "較早的訊息",
    "es": "Mensajes anteriores",
    "id": "Pesan sebelumnya",
    "vi": "Tin nhắn cũ hơn",
    "th": "ข้อความก่อนหน้า",
    "pt": "Mensagens anteriores",
    "fr": "Messages précédents",
    ru: "Более старые сообщения"

  },
  "m49f3c8c09d65": {
    "ja": "会話を始める",
    "zh-Hans": "开始对话",
    "zh-Hant": "開始對話",
    "es": "Iniciar la conversación",
    "id": "Mulai percakapan",
    "vi": "Bắt đầu trò chuyện",
    "th": "เริ่มบทสนทนา",
    "pt": "Começar a conversa",
    "fr": "Lancer la conversation",
    ru: "Начните разговор"

  },
  "m59ae8783649d": {
    "ja": " · あなた",
    "zh-Hans": " · 您",
    "zh-Hant": " · 您",
    "es": " · Tú",
    "id": " · Kamu",
    "vi": " · Bạn",
    "th": " · คุณ",
    "pt": " · Você",
    "fr": " · Vous",
    ru: " · Ты"

  },
  "m7c5468397c57": {
    "ja": "削除されたメッセージ",
    "zh-Hans": "消息已移除",
    "zh-Hant": "訊息已移除",
    "es": "Mensaje eliminado",
    "id": "Pesan dihapus",
    "vi": "Tin nhắn đã bị xóa",
    "th": "ข้อความถูกลบแล้ว",
    "pt": "Mensagem removida",
    "fr": "Message supprimé",
    ru: "Сообщение удалено"

  },
  "m7845fff837e6": {
    "ja": "{0}のメッセージにリアクション",
    "zh-Hans": "回应{0}的消息",
    "zh-Hant": "回應{0}的訊息",
    "es": "Reaccionar al mensaje de {0}",
    "id": "Beri reaksi pada pesan {0}",
    "vi": "Bày tỏ cảm xúc với tin nhắn của {0}",
    "th": "แสดงความรู้สึกต่อข้อความของ {0}",
    "pt": "Reagir à mensagem de {0}",
    "fr": "Réagir au message de {0}",
    ru: "Отреагируйте на сообщение {0}"

  },
  "ma5950e24e959": {
    "ja": "返信",
    "zh-Hans": "回复",
    "zh-Hant": "回復",
    "es": "Responder",
    "id": "Balas",
    "vi": "Trả lời",
    "th": "ตอบกลับ",
    "pt": "Responder",
    "fr": "Répondre",
    ru: "Ответить"

  },
  "ma6fe70580183": {
    "ja": "削除",
    "zh-Hans": "删除",
    "zh-Hant": "刪除",
    "es": "Eliminar",
    "id": "Hapus",
    "vi": "Xóa",
    "th": "ลบ",
    "pt": "Excluir",
    "fr": "Supprimer",
    ru: "Удалить"

  },
  "m36585e2c322a": {
    "ja": "リアクションを選択",
    "zh-Hans": "选择回应",
    "zh-Hant": "選擇回應",
    "es": "Elegir una reacción",
    "id": "Pilih reaksi",
    "vi": "Chọn cảm xúc",
    "th": "เลือกความรู้สึก",
    "pt": "Escolher uma reação",
    "fr": "Choisir une réaction",
    ru: "Выберите реакцию"

  },
  "mad0ae2853f98": {
    "ja": "新着メッセージ{0}",
    "zh-Hans": "新消息{0}",
    "zh-Hant": "新訊息{0}",
    "es": "Mensajes nuevos{0}",
    "id": "Pesan baru{0}",
    "vi": "Tin nhắn mới{0}",
    "th": "ข้อความใหม่{0}",
    "pt": "Novas mensagens{0}",
    "fr": "Nouveaux messages{0}",
    ru: "Новые сообщения {0}"

  },
  "md653039b56bd": {
    "ja": "最新のメッセージ",
    "zh-Hans": "最新消息",
    "zh-Hant": "最新訊息",
    "es": "Últimos mensajes",
    "id": "Pesan terbaru",
    "vi": "Tin nhắn mới nhất",
    "th": "ข้อความล่าสุด",
    "pt": "Mensagens mais recentes",
    "fr": "Derniers messages",
    ru: "Последние сообщения"

  },
  "m1cef6379660f": {
    "ja": "再接続中…",
    "zh-Hans": "正在重新连接…",
    "zh-Hant": "正在重新連接…",
    "es": "Reconectando…",
    "id": "Menghubungkan kembali…",
    "vi": "Đang kết nối lại…",
    "th": "กำลังเชื่อมต่อใหม่…",
    "pt": "Reconectando…",
    "fr": "Reconnexion…",
    ru: "Воссоединение…"

  },
  "m4e71035a1288": {
    "ja": "{0}に返信中",
    "zh-Hans": "正在回复{0}",
    "zh-Hant": "正在回復{0}",
    "es": "Respondiendo a {0}",
    "id": "Membalas {0}",
    "vi": "Đang trả lời {0}",
    "th": "กำลังตอบกลับ {0}",
    "pt": "Respondendo a {0}",
    "fr": "Réponse à {0}",
    ru: "В ответ на {0}"

  },
  "m670665cad274": {
    "ja": "選択したメッセージに返信",
    "zh-Hans": "回复所选消息",
    "zh-Hant": "回復所選訊息",
    "es": "Responder al mensaje seleccionado",
    "id": "Balas pesan yang dipilih",
    "vi": "Trả lời tin nhắn đã chọn",
    "th": "ตอบกลับข้อความที่เลือก",
    "pt": "Responder à mensagem selecionada",
    "fr": "Répondre au message sélectionné",
    ru: "Ответить на выбранное сообщение"

  },
  "m470a320c44d3": {
    "ja": "返信をキャンセル",
    "zh-Hans": "取消回复",
    "zh-Hant": "取消回復",
    "es": "Cancelar respuesta",
    "id": "Batalkan balasan",
    "vi": "Hủy trả lời",
    "th": "ยกเลิกการตอบกลับ",
    "pt": "Cancelar resposta",
    "fr": "Annuler la réponse",
    ru: "Отменить ответ"

  },
  "m3ce78ac67c5f": {
    "ja": "メッセージ",
    "zh-Hans": "消息",
    "zh-Hant": "訊息",
    "es": "Mensaje",
    "id": "Pesan",
    "vi": "Tin nhắn",
    "th": "ข้อความ",
    "pt": "Mensagem",
    "fr": "Message",
    ru: "Сообщение"

  },
  "m666e214b3d6f": {
    "ja": "ファン同士で思いを共有しましょう",
    "zh-Hans": "与其他粉丝分享想法",
    "zh-Hant": "與其他粉絲分享想法",
    "es": "Comparte una idea con otros fans",
    "id": "Bagikan pendapat dengan penggemar lain",
    "vi": "Chia sẻ suy nghĩ với các fan khác",
    "th": "แบ่งปันความคิดกับแฟนคนอื่นๆ",
    "pt": "Compartilhe uma ideia com outros fãs",
    "fr": "Partagez une idée avec d’autres fans",
    ru: "Поделитесь своими мыслями с другими фанатами."

  },
  "m1fbd205d0eda": {
    "ja": "メッセージの絵文字",
    "zh-Hans": "消息表情",
    "zh-Hant": "訊息表情",
    "es": "Emoji del mensaje",
    "id": "Emoji pesan",
    "vi": "Emoji trong tin nhắn",
    "th": "อีโมจิในข้อความ",
    "pt": "Emoji da mensagem",
    "fr": "Emoji du message",
    ru: "Сообщение с эмодзи"

  },
  "m4d35f5e0b4cd": {
    "ja": "メッセージを送信",
    "zh-Hans": "发送消息",
    "zh-Hant": "發送訊息",
    "es": "Enviar mensaje",
    "id": "Kirim pesan",
    "vi": "Gửi tin nhắn",
    "th": "ส่งข้อความ",
    "pt": "Enviar mensagem",
    "fr": "Envoyer le message",
    ru: "Отправить сообщение"

  },
  "m4bf364149fc6": {
    "ja": "ログインして会話に参加",
    "zh-Hans": "登录并加入对话",
    "zh-Hant": "登入並加入對話",
    "es": "Inicia sesión para unirte a la conversación",
    "id": "Masuk untuk bergabung dalam percakapan",
    "vi": "Đăng nhập để tham gia trò chuyện",
    "th": "เข้าสู่ระบบเพื่อร่วมพูดคุย",
    "pt": "Entre para participar da conversa",
    "fr": "Connectez-vous pour rejoindre la conversation",
    ru: "Войдите в систему, чтобы присоединиться к обсуждению."

  }
} satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__lounge__ui__lounge-screen") : messagesSource;
