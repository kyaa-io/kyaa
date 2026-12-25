import type { AppLocale } from '@/i18n/locales';
const copy:Record<AppLocale,readonly [string,string,string,string,string]>={
 ko:['아직 대화가 없어요.','입장 조건','팬 인증 완료','{tier} 이상','입장 조건 확인'],
 mn: ['Одоогоор мессеж алга.','Оролцох шаардлага','Фэн баталгаажуулалт дууссан','{tier} ба түүнээс дээш','Оролцох шаардлагыг шалгах'],
 en:['No messages yet.','Entry requirements','Fan verification completed','{tier} or higher','Check entry requirements'],
 ja:['まだ会話がありません。','入室条件','ファン認証済み','{tier}以上','入室条件を確認'],
 'zh-Hans':['暂无消息。','进入条件','已完成粉丝认证','{tier}及以上','查看进入条件'],
 'zh-Hant':['尚無訊息。','進入條件','已完成粉絲認證','{tier}及以上','查看進入條件'],
 es:['Aún no hay mensajes.','Requisitos de acceso','Verificación de fan completada','{tier} o superior','Ver requisitos'],
 id:['Belum ada pesan.','Syarat masuk','Verifikasi penggemar selesai','{tier} atau lebih tinggi','Lihat syarat masuk'],
 vi:['Chưa có tin nhắn.','Điều kiện vào phòng','Đã xác minh người hâm mộ','Từ {tier} trở lên','Xem điều kiện'],
 th:['ยังไม่มีข้อความ','เงื่อนไขเข้าห้อง','ยืนยันแฟนแล้ว','{tier} ขึ้นไป','ดูเงื่อนไขเข้าห้อง'],
 pt:['Ainda não há mensagens.','Requisitos de entrada','Verificação de fã concluída','{tier} ou superior','Ver requisitos'],
 fr:['Aucun message pour le moment.','Conditions d’accès','Vérification fan effectuée','{tier} ou supérieur','Voir les conditions'],
 ru:['Пока нет сообщений.','Условия входа','Проверка фаната пройдена','{tier} и выше','Посмотреть условия'],
};
export function roomEntryCopy(locale:AppLocale){const [empty,title,verified,minimum,check]=copy[locale];return {empty,title,verified,minimum,check};}

export const roomMessageLabel:Record<AppLocale,string>={ko:'메시지',mn: 'Мессеж', en:'Message',ja:'メッセージ','zh-Hans':'消息','zh-Hant':'訊息',es:'Mensaje',id:'Pesan',vi:'Tin nhắn',th:'ข้อความ',pt:'Mensagem',fr:'Message',ru:'Сообщение'};

export const roomContextCopy:Record<AppLocale,readonly [string,string]>={ko:['참여 팬','크리에이터'],mn: ['Оролцож буй фэнүүд','Бүтээгч'], en:['Participating fans','Creator'],ja:['参加ファン','クリエイター'],'zh-Hans':['参与粉丝','创作者'],'zh-Hant':['參與粉絲','創作者'],es:['Fans participantes','Creador'],id:['Penggemar yang ikut','Kreator'],vi:['Fan tham gia','Nhà sáng tạo'],th:['แฟนที่เข้าร่วม','ครีเอเตอร์'],pt:['Fãs participantes','Criador'],fr:['Fans participants','Créateur'],ru:['Участвующие фанаты','Автор']};

