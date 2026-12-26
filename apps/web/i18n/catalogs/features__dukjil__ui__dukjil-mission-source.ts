import type { TranslatedMessage } from "../messages";

export const messages = {
  "dukjilPageTitle": {
    "ja": "{0} 出席チェック",
    "zh-Hans": "{0} 出勤打卡",
    "zh-Hant": "{0} 出勤打卡",
    "es": "Asistencia de {0}",
    "id": "Absen {0}",
    "vi": "Điểm danh {0}",
    "th": "เช็กชื่อ {0}",
    "pt": "Check-in de {0}",
    "fr": "Présence {0}",
    "ru": "Отметка: {0}",
    "mn": "{0} ирц"
  },
  "dukjilDayDone": {
    "ja": "{0}日目 完了",
    "zh-Hans": "第 {0} 天已完成",
    "zh-Hant": "第 {0} 天已完成",
    "es": "Día {0} hecho",
    "id": "Hari ke-{0} selesai",
    "vi": "Đã xong ngày {0}",
    "th": "วันที่ {0} เสร็จแล้ว",
    "pt": "Dia {0} concluído",
    "fr": "Jour {0} fait",
    "ru": "День {0} выполнен",
    "mn": "{0}-р өдөр дууссан"
  },
  "dukjilStampCount": {
    "ja": "{0}個",
    "zh-Hans": "{0} 个",
    "zh-Hant": "{0} 個",
    "es": "{0}",
    "id": "{0}",
    "vi": "{0}",
    "th": "{0}",
    "pt": "{0}",
    "fr": "{0}",
    "ru": "{0}",
    "mn": "{0}"
  },
  "missionTaskCheckin": {
    "ja": "今日出席します",
    "zh-Hans": "今天出勤",
    "zh-Hant": "今天出勤",
    "es": "Marca asistencia hoy",
    "id": "Absen hari ini",
    "vi": "Điểm danh hôm nay",
    "th": "เช็กชื่อวันนี้",
    "pt": "Faça check-in hoje",
    "fr": "Pointez aujourd'hui",
    "ru": "Отметьтесь сегодня",
    "mn": "Өнөөдөр ирц бүртгүүлэх"
  },
  "missionTaskPost": {
    "ja": "ファン掲示板に投稿します",
    "zh-Hans": "在粉丝板块发帖",
    "zh-Hant": "在粉絲版發文",
    "es": "Publica en el tablón de fans",
    "id": "Unggah tulisan di papan penggemar",
    "vi": "Đăng bài lên bảng fan",
    "th": "โพสต์ในบอร์ดแฟน",
    "pt": "Publique no mural de fãs",
    "fr": "Publiez sur le forum des fans",
    "ru": "Напишите пост на доске фанатов",
    "mn": "Фэн самбарт нийтлэл бичих"
  },
  "missionTaskComment": {
    "ja": "ファン掲示板の投稿にコメントします",
    "zh-Hans": "评论粉丝板块的帖子",
    "zh-Hant": "留言回覆粉絲版貼文",
    "es": "Comenta una publicación del tablón",
    "id": "Komentari tulisan di papan penggemar",
    "vi": "Bình luận bài trên bảng fan",
    "th": "คอมเมนต์โพสต์ในบอร์ดแฟน",
    "pt": "Comente uma publicação do mural",
    "fr": "Commentez un message du forum",
    "ru": "Прокомментируйте пост на доске",
    "mn": "Фэн самбарын нийтлэлд сэтгэгдэл бичих"
  },
  "missionTaskShare": {
    "ja": "SNSに投稿した投稿のアドレスを認証します", "zh-Hans": "认证你在社交媒体发布的帖子地址", "zh-Hant": "認證你在社群媒體發布的貼文網址", "es": "Verifica la dirección de tu publicación en redes", "id": "Verifikasi alamat postingan media sosialmu", "vi": "Xác nhận địa chỉ bài đăng mạng xã hội của bạn", "th": "ยืนยันลิงก์โพสต์โซเชียลของคุณ", "pt": "Verifique o endereço do seu post nas redes", "fr": "Vérifiez l’adresse de votre publication sur les réseaux", "ru": "Подтвердите адрес своей публикации в соцсети",
    "mn": "Нийгмийн сүлжээний нийтлэлийнхээ хаягийг баталгаажуулах"
  },
  "missionTaskInvite": {
    "ja": "招待リンクで友だちを誘います",
    "zh-Hans": "用邀请链接带来好友",
    "zh-Hant": "用邀請連結帶來好友",
    "es": "Trae a un amigo con tu enlace",
    "id": "Ajak teman lewat tautan undangan",
    "vi": "Mời bạn qua liên kết mời",
    "th": "ชวนเพื่อนด้วยลิงก์เชิญ",
    "pt": "Traga um amigo com seu link",
    "fr": "Invitez un ami avec votre lien",
    "ru": "Пригласите друга по ссылке",
    "mn": "Урилгын холбоосоор найзаа авчрах"
  },
  "missionTaskProof": {
    "ja": "条件を確認して認証を提出します",
    "zh-Hans": "确认条件并提交认证",
    "zh-Hant": "確認條件並提交認證",
    "es": "Revisa las condiciones y envía la prueba",
    "id": "Cek syarat lalu kirim bukti",
    "vi": "Xem điều kiện rồi gửi xác nhận",
    "th": "ดูเงื่อนไขแล้วส่งหลักฐาน",
    "pt": "Veja as condições e envie a prova",
    "fr": "Vérifiez les conditions et envoyez la preuve",
    "ru": "Проверьте условия и отправьте подтверждение",
    "mn": "Нөхцөлийг шалгаад баталгаа илгээх"
  },
  "missionTaskQuiz": {
    "ja": "入国審査の問題に答えます",
    "zh-Hans": "回答入境审查问题",
    "zh-Hant": "回答入境審查問題",
    "es": "Responde la revisión de entrada",
    "id": "Jawab soal pemeriksaan masuk",
    "vi": "Trả lời câu hỏi kiểm tra nhập cảnh",
    "th": "ตอบคำถามตรวจคนเข้าเมือง",
    "pt": "Responda à revisão de entrada",
    "fr": "Répondez au contrôle d'entrée",
    "ru": "Ответьте на вопросы проверки",
    "mn": "Элсэлтийн шалгалтын асуултад хариулах"
  },
  "missionTaskSubscription": {
    "ja": "SNSに投稿した内容のスクリーンショットを提出します",
    "zh-Hans": "提交你在社交媒体发布内容的截图",
    "zh-Hant": "提交你在社群媒體發布內容的截圖",
    "es": "Envía una captura de tu publicación en redes",
    "id": "Kirim tangkapan layar postingan media sosialmu",
    "vi": "Gửi ảnh chụp bài đăng mạng xã hội của bạn",
    "th": "ส่งภาพหน้าจอโพสต์โซเชียลของคุณ",
    "pt": "Envie um print do seu post nas redes",
    "fr": "Envoyez une capture de votre publication sur les réseaux",
    "ru": "Отправьте скриншот своей публикации в соцсети",
    "mn": "Нийгмийн сүлжээний нийтлэлийнхээ дэлгэцийн зургийг илгээх"
  },
  "missionTaskSteady": {
    "ja": "{0}日連続で出席します",
    "zh-Hans": "连续出勤 {0} 天",
    "zh-Hant": "連續出勤 {0} 天",
    "es": "Marca asistencia {0} días seguidos",
    "id": "Absen {0} hari berturut-turut",
    "vi": "Điểm danh {0} ngày liên tiếp",
    "th": "เช็กชื่อติดต่อกัน {0} วัน",
    "pt": "Faça check-in {0} dias seguidos",
    "fr": "Pointez {0} jours de suite",
    "ru": "Отмечайтесь {0} дней подряд",
    "mn": "Дараалан {0} өдөр ирц бүртгүүлэх"
  },
  "missionTaskSteadyPlain": {
    "ja": "数日連続で出席します",
    "zh-Hans": "连续几天出勤",
    "zh-Hant": "連續幾天出勤",
    "es": "Marca asistencia varios días seguidos",
    "id": "Absen beberapa hari berturut-turut",
    "vi": "Điểm danh vài ngày liên tiếp",
    "th": "เช็กชื่อติดต่อกันหลายวัน",
    "pt": "Faça check-in vários dias seguidos",
    "fr": "Pointez plusieurs jours de suite",
    "ru": "Отмечайтесь несколько дней подряд",
    "mn": "Хэд хоногийн турш дараалан ирц бүртгүүлэх"
  },
  "missionsTitle": {
    "ja": "今日のミッション", "zh-Hans": "今日任务", "zh-Hant": "今日任務", "es": "Misiones de hoy", "id": "Misi hari ini", "vi": "Nhiệm vụ hôm nay", "th": "ภารกิจวันนี้", "pt": "Missões de hoje", "fr": "Missions du jour", "ru": "Задания на сегодня",
    "mn": "Өнөөдрийн даалгаврууд"
  },
  "missionsAllClear": {
    "ja": "すべて完了", "zh-Hans": "全部完成", "zh-Hant": "全部完成", "es": "Todo completado", "id": "Semua selesai", "vi": "Hoàn thành tất cả", "th": "สำเร็จทั้งหมด", "pt": "Tudo concluído", "fr": "Tout terminé", "ru": "Всё выполнено",
    "mn": "Бүгд дууссан"
  },
  "missionDoneShort": {
    "ja": "完了", "zh-Hans": "完成", "zh-Hant": "完成", "es": "Hecho", "id": "Selesai", "vi": "Xong", "th": "เสร็จแล้ว", "pt": "Concluído", "fr": "Fait", "ru": "Готово",
    "mn": "Дууссан"
  },
  "missionsTodayEarned": {
    "ja": "今日 +{0}P", "zh-Hans": "今日 +{0}P", "zh-Hant": "今日 +{0}P", "es": "Hoy +{0}P", "id": "Hari ini +{0}P", "vi": "Hôm nay +{0}P", "th": "วันนี้ +{0}P", "pt": "Hoje +{0}P", "fr": "Aujourd’hui +{0}P", "ru": "Сегодня +{0}P",
    "mn": "Өнөөдөр +{0}P"
  },
  "checkinRewardDaily": {
    "ja": "毎日の出席", "zh-Hans": "每日打卡", "zh-Hant": "每日打卡", "es": "Asistencia diaria", "id": "Absen harian", "vi": "Điểm danh hằng ngày", "th": "เช็กชื่อรายวัน", "pt": "Check-in diário", "fr": "Présence quotidienne", "ru": "Ежедневная отметка",
    "mn": "Өдөр тутмын ирц"
  },
  "checkinRewardBonus": {
    "ja": "{0}日目ボーナス", "zh-Hans": "第 {0} 天奖励", "zh-Hant": "第 {0} 天獎勵", "es": "Bono del día {0}", "id": "Bonus hari ke-{0}", "vi": "Thưởng ngày {0}", "th": "โบนัสวันที่ {0}", "pt": "Bônus do dia {0}", "fr": "Bonus du jour {0}", "ru": "Бонус дня {0}",
    "mn": "{0}-р өдрийн урамшуулал"
  },
  "gaugeCount": {
    "ja": "{0} / {1}人",
    "zh-Hans": "{0} / {1} 人",
    "zh-Hant": "{0} / {1} 人",
    "es": "{0} / {1}",
    "id": "{0} / {1}",
    "vi": "{0} / {1}",
    "th": "{0} / {1}",
    "pt": "{0} / {1}",
    "fr": "{0} / {1}",
    "ru": "{0} / {1}",
    "mn": "{0} / {1}"
  }
} satisfies Record<string, TranslatedMessage>;
