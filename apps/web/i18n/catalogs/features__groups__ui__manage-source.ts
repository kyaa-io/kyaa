import type { TranslatedMessage } from "../messages";
import { splitMessages } from "../pack-registry";

const messagesSource = {
  "eventsEmpty": {
    "ja": "イベントはまだありません",
    "zh-Hans": "还没有活动",
    "zh-Hant": "還沒有活動",
    "es": "Aún no hay eventos",
    "id": "Belum ada acara",
    "vi": "Chưa có sự kiện",
    "th": "ยังไม่มีกิจกรรม",
    "pt": "Ainda não há eventos",
    "fr": "Aucun événement pour l’instant",
    "ru": "Пока нет мероприятий"
  },
  "missionsEmpty": {
    "ja": "ミッションはまだありません",
    "zh-Hans": "还没有任务",
    "zh-Hant": "還沒有任務",
    "es": "Aún no hay misiones",
    "id": "Belum ada misi",
    "vi": "Chưa có nhiệm vụ",
    "th": "ยังไม่มีภารกิจ",
    "pt": "Ainda não há missões",
    "fr": "Aucune mission pour l’instant",
    "ru": "Пока нет миссий"
  },
  "giftsTab": {
    "ja": "ギフト申請",
    "zh-Hans": "礼品申请",
    "zh-Hant": "禮品申請",
    "es": "Solicitudes de regalos",
    "id": "Pengajuan hadiah",
    "vi": "Đăng ký quà tặng",
    "th": "คำขอของรางวัล",
    "pt": "Pedidos de presentes",
    "fr": "Demandes de cadeaux",
    "ru": "Заявки на подарки"
  },
  "reportsEmpty": {
    "ja": "届いた通報はありません",
    "zh-Hans": "暂无举报",
    "zh-Hant": "暫無檢舉",
    "es": "Aún no hay reportes",
    "id": "Belum ada laporan",
    "vi": "Chưa có báo cáo",
    "th": "ยังไม่มีการรายงาน",
    "pt": "Ainda não há denúncias",
    "fr": "Aucun signalement",
    "ru": "Жалоб пока нет"
  },
  "eventName": {
    "ja": "イベント名",
    "zh-Hans": "活动名称",
    "zh-Hant": "活動名稱",
    "es": "Nombre del evento",
    "id": "Nama acara",
    "vi": "Tên sự kiện",
    "th": "ชื่อกิจกรรม",
    "pt": "Nome do evento",
    "fr": "Nom de l’événement",
    "ru": "Название события"
  },
  "eventLocation": {
    "ja": "場所またはリンク",
    "zh-Hans": "地点或链接",
    "zh-Hant": "地點或連結",
    "es": "Lugar o enlace",
    "id": "Tempat atau tautan",
    "vi": "Địa điểm hoặc liên kết",
    "th": "สถานที่หรือลิงก์",
    "pt": "Local ou link",
    "fr": "Lieu ou lien",
    "ru": "Место или ссылка"
  },
  "eventLocationAdd": {
    "ja": "場所またはリンクを追加",
    "zh-Hans": "添加地点或链接",
    "zh-Hant": "新增地點或連結",
    "es": "Añadir lugar o enlace",
    "id": "Tambahkan tempat atau tautan",
    "vi": "Thêm địa điểm hoặc liên kết",
    "th": "เพิ่มสถานที่หรือลิงก์",
    "pt": "Adicionar local ou link",
    "fr": "Ajouter un lieu ou un lien",
    "ru": "Добавить место или ссылку"
  },
  "eventLocationUndecided": {
    "ja": "場所未定",
    "zh-Hans": "地点待定",
    "zh-Hant": "地點待定",
    "es": "Lugar por confirmar",
    "id": "Tempat menyusul",
    "vi": "Địa điểm sẽ thông báo sau",
    "th": "สถานที่แจ้งภายหลัง",
    "pt": "Local a confirmar",
    "fr": "Lieu à confirmer",
    "ru": "Место уточняется"
  },
  "eventDescription": {
    "ja": "説明",
    "zh-Hans": "说明",
    "zh-Hant": "說明",
    "es": "Descripción",
    "id": "Deskripsi",
    "vi": "Mô tả",
    "th": "รายละเอียด",
    "pt": "Descrição",
    "fr": "Description",
    "ru": "Описание"
  },
  "eventDescriptionAdd": {
    "ja": "説明を追加",
    "zh-Hans": "添加说明",
    "zh-Hant": "新增說明",
    "es": "Añadir descripción",
    "id": "Tambahkan deskripsi",
    "vi": "Thêm mô tả",
    "th": "เพิ่มรายละเอียด",
    "pt": "Adicionar descrição",
    "fr": "Ajouter une description",
    "ru": "Добавить описание"
  },
  "eventOptions": {
    "ja": "イベントオプション",
    "zh-Hans": "活动选项",
    "zh-Hant": "活動選項",
    "es": "Opciones del evento",
    "id": "Opsi acara",
    "vi": "Tùy chọn sự kiện",
    "th": "ตัวเลือกกิจกรรม",
    "pt": "Opções do evento",
    "fr": "Options de l’événement",
    "ru": "Параметры события"
  },
  "eventNoLimit": {
    "ja": "制限なし",
    "zh-Hans": "不限",
    "zh-Hant": "不限",
    "es": "Sin límite",
    "id": "Tanpa batas",
    "vi": "Không giới hạn",
    "th": "ไม่จำกัด",
    "pt": "Sem limite",
    "fr": "Sans limite",
    "ru": "Без ограничений"
  },
  "eventApplyPeriod": {
    "ja": "申請期間",
    "zh-Hans": "报名时间",
    "zh-Hant": "報名時間",
    "es": "Periodo de inscripción",
    "id": "Periode pendaftaran",
    "vi": "Thời gian đăng ký",
    "th": "ช่วงเวลาสมัคร",
    "pt": "Período de inscrição",
    "fr": "Période d’inscription",
    "ru": "Период заявок"
  },
  "eventApplyDefault": {
    "ja": "今から開始前まで",
    "zh-Hans": "从现在到开始前",
    "zh-Hant": "從現在到開始前",
    "es": "Desde ahora hasta el inicio",
    "id": "Dari sekarang hingga mulai",
    "vi": "Từ bây giờ đến khi bắt đầu",
    "th": "ตั้งแต่ตอนนี้จนถึงเวลาเริ่ม",
    "pt": "De agora até o início",
    "fr": "De maintenant jusqu’au début",
    "ru": "С этого момента до начала"
  },
  "eventCoverAdd": {
    "ja": "カバー写真を追加",
    "zh-Hans": "添加封面照片",
    "zh-Hant": "新增封面照片",
    "es": "Añadir foto de portada",
    "id": "Tambahkan foto sampul",
    "vi": "Thêm ảnh bìa",
    "th": "เพิ่มรูปหน้าปก",
    "pt": "Adicionar foto de capa",
    "fr": "Ajouter une photo de couverture",
    "ru": "Добавить обложку"
  },
  "eventCoverChange": {
    "ja": "カバー写真を変更",
    "zh-Hans": "更换封面照片",
    "zh-Hant": "更換封面照片",
    "es": "Cambiar foto de portada",
    "id": "Ganti foto sampul",
    "vi": "Đổi ảnh bìa",
    "th": "เปลี่ยนรูปหน้าปก",
    "pt": "Alterar foto de capa",
    "fr": "Changer la photo de couverture",
    "ru": "Изменить обложку"
  },
  "eventReapproval": {
    "ja": "この内容を変更すると再度承認が必要です",
    "zh-Hans": "更改此内容需要重新审核",
    "zh-Hant": "變更此內容需要重新審核",
    "es": "Si cambias esto, deberá aprobarse de nuevo",
    "id": "Mengubah ini perlu persetujuan ulang",
    "vi": "Thay đổi nội dung này cần được duyệt lại",
    "th": "หากเปลี่ยนส่วนนี้ต้องขออนุมัติใหม่",
    "pt": "Alterar isto exige nova aprovação",
    "fr": "Cette modification nécessite une nouvelle approbation",
    "ru": "После этого изменения нужно новое одобрение"
  },
  "eventInvalidDates": {
    "ja": "終了は開始より後に、申請締切は終了より前にしてください",
    "zh-Hans": "请将结束时间设在开始之后，报名截止设在结束之前",
    "zh-Hant": "請將結束時間設在開始之後，報名截止設在結束之前",
    "es": "Pon el fin después del inicio y el cierre de inscripción antes del fin",
    "id": "Atur selesai setelah mulai dan tutup pendaftaran sebelum selesai",
    "vi": "Đặt giờ kết thúc sau giờ bắt đầu và hạn đăng ký trước giờ kết thúc",
    "th": "ตั้งเวลาสิ้นสุดหลังเวลาเริ่ม และปิดรับสมัครก่อนเวลาสิ้นสุด",
    "pt": "Defina o fim depois do início e o fechamento das inscrições antes do fim",
    "fr": "Placez la fin après le début et la clôture des inscriptions avant la fin",
    "ru": "Окончание должно быть позже начала, а приём заявок должен закрыться до окончания"
  }
} as const satisfies Record<string, TranslatedMessage>;
/** Browser bundles read the selected language from i18n/packs/*.json instead of carrying all ten (see i18n/pack-registry.ts). */
export const messages: typeof messagesSource = process.browser ? splitMessages("features__groups__ui__manage-source") : messagesSource;
