import type { AppLocale } from '@/i18n/locales';
const copy: Record<AppLocale, readonly [string,string,string,string,string]> = {
 ko:['스탬프 하나, 오늘의 기록','매일 출석하면 마일리지를 받아요','이번 출석 기록','받은 마일리지','출석 스탬프'],
 mn: ['Өнөөдрийн тамга','Өдөр бүр бүртгүүлж миль аваарай','Бүртгэлийн түүх','Авсан миль','Бүртгэлийн тамга'],
 en:['A stamp for today','Check in daily for miles','Check-in record','Miles earned','Check-in stamps'],
 ja:['スタンプで残す今日の記録','毎日の出席でマイル獲得','出席記録','獲得マイル','出席スタンプ'],
 'zh-Hans':['用印章记录今天','每天签到得里程','签到记录','已获里程','签到印章'],
 'zh-Hant':['用印章記錄今天','每天簽到得里程','簽到記錄','已獲里程','簽到印章'],
 es:['Un sello para hoy','Millas por registrarte cada día','Registro de asistencia','Millas obtenidas','Sellos de asistencia'],
 id:['Stempel untuk hari ini','Check-in setiap hari untuk mil','Catatan check-in','Mil diperoleh','Stempel presensi'],
 vi:['Một dấu cho hôm nay','Điểm danh mỗi ngày nhận dặm','Lịch sử điểm danh','Dặm đã nhận','Dấu điểm danh'],
 th:['ตราประทับบันทึกวันนี้','เช็กอินทุกวันรับไมล์','ประวัติเช็กอิน','ไมล์ที่ได้รับ','ตราเช็กอิน'],
 pt:['Um carimbo para hoje','Milhas por check-in diário','Registro de presença','Milhas recebidas','Carimbos de presença'],
 fr:['Un tampon pour aujourd’hui','Des miles à chaque présence quotidienne','Historique de présence','Miles gagnés','Tampons de présence'],
 ru:['Штамп за сегодня','Мили за ежедневное посещение','История посещений','Получено миль','Штампы посещений'],
};
export function attendanceCopy(locale: AppLocale) { const [title,daily,record,earned,stamps]=copy[locale]; return {title,daily,record,earned,stamps}; }
const firstStamp: Record<AppLocale,string> = {ko:'오늘 첫 스탬프를 찍어요',mn: 'Өнөөдөр анхны тамгаа аваарай', en:'Get your first stamp today',ja:'今日、最初のスタンプを押しましょう','zh-Hans':'今天盖下第一枚印章','zh-Hant':'今天蓋下第一枚印章',es:'Consigue tu primer sello hoy',id:'Dapatkan stempel pertamamu hari ini',vi:'Nhận dấu đầu tiên hôm nay',th:'รับตราประทับแรกวันนี้',pt:'Ganhe seu primeiro carimbo hoje',fr:'Obtenez votre premier tampon aujourd’hui',ru:'Получите первый штамп сегодня'};
export function attendanceFirstStampLabel(locale: AppLocale) { return firstStamp[locale]; }
const recordLink: Record<AppLocale,string> = {ko:'내 출석 기록 보기',mn: 'Миний бүртгэлийн түүхийг үзэх', en:'View my check-in record',ja:'出席記録を見る','zh-Hans':'查看签到记录','zh-Hant':'查看簽到記錄',es:'Ver mi registro de asistencia',id:'Lihat catatan check-in',vi:'Xem lịch sử điểm danh',th:'ดูประวัติเช็กอิน',pt:'Ver o meu registo de presença',fr:'Voir mon historique de présence',ru:'Моя история посещений'};
export function attendanceRecordLabel(locale: AppLocale) { return recordLink[locale]; }
const pendingTitle: Record<AppLocale,string> = {ko:'요청을 확인하고 있어요',mn: 'Хүсэлтийг шалгаж байна', en:'Checking your request',ja:'リクエストを確認しています','zh-Hans':'正在确认请求','zh-Hant':'正在確認請求',es:'Comprobando tu solicitud',id:'Memeriksa permintaanmu',vi:'Đang kiểm tra yêu cầu',th:'กำลังตรวจสอบคำขอ',pt:'A verificar o seu pedido',fr:'Vérification de votre demande',ru:'Проверяем ваш запрос'};
export function walletPendingTitle(locale: AppLocale) { return pendingTitle[locale]; }
const recoverTitle: Record<AppLocale,string> = {ko:'오늘부터 다시 이어가요',mn: 'Өнөөдөр дараалалаа үргэлжлүүлээрэй', en:'Pick your streak back up today',ja:'今日からまた続けましょう','zh-Hans':'从今天起重新连续签到','zh-Hant':'從今天起重新連續簽到',es:'Retoma tu racha hoy',id:'Lanjutkan lagi mulai hari ini',vi:'Tiếp tục chuỗi từ hôm nay',th:'เริ่มต่อเนื่องใหม่ตั้งแต่วันนี้',pt:'Retome a sua sequência hoje',fr:'Reprenez votre série dès aujourd’hui',ru:'Продолжите серию с сегодняшнего дня'};
export function attendanceRecoverLabel(locale: AppLocale) { return recoverTitle[locale]; }
const tomorrowLabel: Record<AppLocale,string> = {ko:'내일 오면',mn: 'Маргааш', en:'Tomorrow',ja:'明日は','zh-Hans':'明天可得','zh-Hant':'明天可得',es:'Mañana',id:'Besok',vi:'Ngày mai',th:'พรุ่งนี้',pt:'Amanhã',fr:'Demain',ru:'Завтра'};
export function attendanceTomorrowLabel(locale: AppLocale) { return tomorrowLabel[locale]; }
