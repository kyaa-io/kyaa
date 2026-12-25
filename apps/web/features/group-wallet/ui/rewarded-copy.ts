import type {AppLocale} from '@/i18n/locales';

/** 마일리지 표기를 켠 환경(DOC-1pam0-MILEAGE-WORDING): '포인트는 차감되지 않았어요' 계열 문장의 포인트 낱말만 마일리지 단위 낱말(공통 표기 단위)로 바꾼다. mn은 영어를 따른다. */
const mileageWords:Partial<Record<AppLocale,readonly (readonly [RegExp,string])[]>>={
 ko:[[/포인트/g,'마일리지']],
 en:[[/No points/g,'No miles']],
 ja:[[/ポイント/g,'マイル']],
 'zh-Hans':[[/积分/g,'里程']],
 'zh-Hant':[[/點數/g,'里程']],
 es:[[/No se descontaron puntos/g,'No se descontaron millas'],[/puntos/g,'millas']],
 id:[[/Poin/g,'Mil']],
 vi:[[/Điểm chưa/g,'Số dặm chưa']],
 th:[[/แต้ม/g,'ไมล์']],
 pt:[[/Nenhum ponto foi descontado/g,'Nenhuma milha foi descontada'],[/pontos/g,'milhas']],
 fr:[[/Aucun point n’a/g,'Aucun mile n’a']],
 ru:[[/Баллы/g,'Мили'],[/баллы/g,'мили']],
};
const toMileage=(locale:AppLocale,text:string)=>(mileageWords[locale==='mn'?'en':locale]??[]).reduce((value,[from,to])=>value.replace(from,to),text);
const copy:Record<AppLocale,readonly [string,string,string,string,string,string,string,string,string]>={
 ko:['교환하기','광고 보기','광고를 불러오고 있어요.','광고 시청이 완료되지 않았어요. 포인트는 차감되지 않았어요.','지금은 볼 수 있는 광고가 없어요. 포인트는 차감되지 않았어요.','광고 준비 중이라 아직 교환할 수 없어요','오늘은 더 교환할 수 없어요. 포인트는 차감되지 않았어요.','요청이 많아요. 잠시 후 다시 시도해 주세요. 포인트는 차감되지 않았어요.','광고 확인 시간이 지났어요. 다시 시도해 주세요. 포인트는 차감되지 않았어요.'],
 mn: ['Солих','Сурталчилгаа үзэх','Сурталчилгааг ачаалж байна.','Сурталчилгаа дуусаагүй. Оноо хасагдаагүй.','Одоогоор үзэх сурталчилгаа алга. Оноо хасагдаагүй.','Сурталчилгаа хараахан тохируулагдаагүй тул солих боломжгүй','Өнөөдөр дахин солих боломжгүй. Оноо хасагдаагүй.','Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу. Оноо хасагдаагүй.','Сурталчилгааны шалгалтын хугацаа дууссан. Дахин оролдоно уу. Оноо хасагдаагүй.'],
 en:['Exchange','Watch ad','Loading the ad.','The ad was not completed. No points were deducted.','No ad is available right now. No points were deducted.','Ads aren’t set up yet, so exchange isn’t available','You can’t exchange any more today. No points were deducted.','Too many requests. Please try again shortly. No points were deducted.','The ad check expired. Please try again. No points were deducted.'],
 ja:['交換する','広告を見る','広告を読み込んでいます。','広告の視聴が完了しませんでした。ポイントは差し引かれていません。','現在表示できる広告がありません。ポイントは差し引かれていません。','広告の準備中のため、まだ交換できません','本日はこれ以上交換できません。ポイントは差し引かれていません。','リクエストが多すぎます。しばらくしてからもう一度お試しください。ポイントは差し引かれていません。','広告の確認期限が切れました。もう一度お試しください。ポイントは差し引かれていません。'],
 'zh-Hans':['兑换','观看广告','正在加载广告。','广告未看完，积分未扣除。','目前没有可观看的广告，积分未扣除。','广告尚在准备中，暂时无法兑换','今天无法再兑换。积分未扣除。','请求过多，请稍后再试。积分未扣除。','广告确认已过期，请重试。积分未扣除。'],
 'zh-Hant':['兌換','觀看廣告','正在載入廣告。','廣告未看完，點數未扣除。','目前沒有可觀看的廣告，點數未扣除。','廣告尚在準備中，暫時無法兌換','今天無法再兌換。點數未扣除。','請求過多，請稍後再試。點數未扣除。','廣告確認已過期，請重試。點數未扣除。'],
 es:['Canjear','Ver anuncio','Cargando el anuncio.','El anuncio no se completó. No se descontaron puntos.','No hay anuncios disponibles ahora. No se descontaron puntos.','Los anuncios aún no están listos, así que no se puede canjear','Hoy no puedes canjear más. No se descontaron puntos.','Demasiadas solicitudes. Inténtalo de nuevo en un momento. No se descontaron puntos.','La verificación del anuncio caducó. Inténtalo de nuevo. No se descontaron puntos.'],
 id:['Tukar','Tonton iklan','Memuat iklan.','Iklan belum selesai. Poin tidak dipotong.','Belum ada iklan tersedia. Poin tidak dipotong.','Iklan masih disiapkan, jadi belum bisa menukar','Hari ini tidak bisa menukar lagi. Poin tidak dipotong.','Terlalu banyak permintaan. Coba lagi sebentar lagi. Poin tidak dipotong.','Verifikasi iklan kedaluwarsa. Coba lagi. Poin tidak dipotong.'],
 vi:['Đổi','Xem quảng cáo','Đang tải quảng cáo.','Quảng cáo chưa xem xong. Điểm chưa bị trừ.','Hiện không có quảng cáo. Điểm chưa bị trừ.','Quảng cáo đang được chuẩn bị nên chưa thể đổi','Hôm nay không thể đổi thêm. Điểm chưa bị trừ.','Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút. Điểm chưa bị trừ.','Xác nhận quảng cáo đã hết hạn. Vui lòng thử lại. Điểm chưa bị trừ.'],
 th:['แลก','ดูโฆษณา','กำลังโหลดโฆษณา','ดูโฆษณาไม่จบ ยังไม่หักแต้ม','ขณะนี้ไม่มีโฆษณา ยังไม่หักแต้ม','โฆษณากำลังเตรียมอยู่ จึงยังแลกไม่ได้','วันนี้แลกเพิ่มไม่ได้แล้ว ยังไม่หักแต้ม','มีคำขอมากเกินไป โปรดลองใหม่ในอีกสักครู่ ยังไม่หักแต้ม','การยืนยันโฆษณาหมดอายุ โปรดลองใหม่ ยังไม่หักแต้ม'],
 pt:['Trocar','Assistir ao anúncio','Carregando o anúncio.','O anúncio não foi concluído. Nenhum ponto foi descontado.','Nenhum anúncio disponível agora. Nenhum ponto foi descontado.','Os anúncios ainda estão em preparação, então ainda não dá para trocar','Hoje não é possível trocar mais. Nenhum ponto foi descontado.','Muitas solicitações. Tente novamente em instantes. Nenhum ponto foi descontado.','A verificação do anúncio expirou. Tente novamente. Nenhum ponto foi descontado.'],
 fr:['Échanger','Regarder la publicité','Chargement de la publicité.','La publicité n’a pas été terminée. Aucun point n’a été déduit.','Aucune publicité disponible pour le moment. Aucun point n’a été déduit.','Les publicités sont en préparation, l’échange n’est pas encore possible','Vous ne pouvez plus échanger aujourd’hui. Aucun point n’a été déduit.','Trop de demandes. Réessayez dans un instant. Aucun point n’a été déduit.','La vérification de la publicité a expiré. Réessayez. Aucun point n’a été déduit.'],
 ru:['Обменять','Смотреть рекламу','Загружаем рекламу.','Реклама не досмотрена. Баллы не списаны.','Сейчас нет доступной рекламы. Баллы не списаны.','Реклама ещё готовится, поэтому обмен пока недоступен','Сегодня больше обменять нельзя. Баллы не списаны.','Слишком много запросов. Повторите чуть позже. Баллы не списаны.','Проверка рекламы истекла. Повторите попытку. Баллы не списаны.'],
};
/** 대표 11/28 195099: the exchange buttons say what a press does — watch an ad, then exchange. */
const adExchangeLabels:Record<AppLocale,string>={ko:'광고보기 교환',en:'Exchange with ad',mn:'Зар үзээд солих',ja:'広告を見て交換','zh-Hans':'看广告兑换','zh-Hant':'看廣告兌換',es:'Canje con anuncio',id:'Tukar via iklan',vi:'Đổi qua quảng cáo',th:'ดูโฆษณาแล้วแลก',pt:'Trocar com anúncio',fr:'Échanger via pub',ru:'Обмен за рекламу'};
const causes:Record<AppLocale,readonly [string,string,string]>={
 ko:['이 기기나 브라우저에서는 광고를 볼 수 없어요. 포인트는 차감되지 않았어요.','광고를 불러오지 못했어요','지금은 광고를 볼 수 없어요. 포인트는 차감되지 않았어요.'],
 mn: ['Энэ төхөөрөмж эсвэл хөтөч дээр сурталчилгаа харуулах боломжгүй. Оноо хасагдаагүй.','Сурталчилгааг ачаалж чадсангүй','Одоогоор сурталчилгаа байхгүй. Оноо хасагдаагүй.'],
 en:['Ads can’t be shown on this device or browser. No points were deducted.','The ad couldn’t be loaded','Ads aren’t available right now. No points were deducted.'],
 ja:['この端末またはブラウザでは広告を表示できません。ポイントは差し引かれていません。','広告を読み込めませんでした','現在、広告を表示できません。ポイントは差し引かれていません。'],
 'zh-Hans':['此设备或浏览器无法显示广告，积分未扣除。','广告加载失败','目前无法观看广告，积分未扣除。'],
 'zh-Hant':['此裝置或瀏覽器無法顯示廣告，點數未扣除。','廣告載入失敗','目前無法觀看廣告，點數未扣除。'],
 es:['Este dispositivo o navegador no puede mostrar anuncios. No se descontaron puntos.','No se pudo cargar el anuncio','Ahora mismo no se pueden ver anuncios. No se descontaron puntos.'],
 id:['Iklan tidak dapat ditampilkan di perangkat atau browser ini. Poin tidak dipotong.','Iklan gagal dimuat','Saat ini iklan tidak dapat ditonton. Poin tidak dipotong.'],
 vi:['Thiết bị hoặc trình duyệt này không thể hiển thị quảng cáo. Điểm chưa bị trừ.','Không tải được quảng cáo','Hiện không thể xem quảng cáo. Điểm chưa bị trừ.'],
 th:['อุปกรณ์หรือเบราว์เซอร์นี้แสดงโฆษณาไม่ได้ ยังไม่หักแต้ม','โหลดโฆษณาไม่สำเร็จ','ขณะนี้ดูโฆษณาไม่ได้ ยังไม่หักแต้ม'],
 pt:['Este dispositivo ou navegador não consegue exibir anúncios. Nenhum ponto foi descontado.','Não foi possível carregar o anúncio','Não é possível assistir a anúncios agora. Nenhum ponto foi descontado.'],
 fr:['Cet appareil ou ce navigateur ne peut pas afficher de publicité. Aucun point n’a été déduit.','La publicité n’a pas pu être chargée','Impossible de regarder une publicité pour le moment. Aucun point n’a été déduit.'],
 ru:['На этом устройстве или в этом браузере нельзя показать рекламу. Баллы не списаны.','Не удалось загрузить рекламу','Сейчас нельзя посмотреть рекламу. Баллы не списаны.'],
};
export function rewardedExchangeCopy(locale:AppLocale,mileage=false){const [action,watch,loading,incomplete,unavailable,adOff,dailyLimit,rateLimited,sessionExpired]=copy[locale].map(text=>mileage?toMileage(locale,text):text) as unknown as typeof copy.ko;const [unsupported,failed,unconfigured]=causes[locale].map(text=>mileage?toMileage(locale,text):text);return {action,adExchange:adExchangeLabels[locale],watch,loading,incomplete,unavailable,unsupported,unconfigured,failed,adOff:unavailable,dailyLimit,rateLimited,sessionExpired};}

/** Messages for failures that happen before an ad is requested (or when a session lapses); undefined falls back to the generic exchange error. */
export function rewardedSessionError(locale:AppLocale,code:string):string|undefined{const c=rewardedExchangeCopy(locale);return code==='GROUP_WALLET_AD_DAILY_LIMIT'?c.dailyLimit:code==='GROUP_WALLET_AD_RATE_LIMITED'?c.rateLimited:code==='GROUP_WALLET_AD_SESSION_INVALID'?c.sessionExpired:code==='GROUP_WALLET_AD_GATE_CLOSED'||code==='GROUP_WALLET_AD_CONFIG_MISSING'?c.adOff:undefined;}

const quantity:Record<AppLocale,readonly [string,string,string,string,string]>={
 ko:['수량','수량 줄이기','수량 늘리기','최대','교환 진행'],
 mn: ['Тоо хэмжээ','Тоог бууруулах','Тоог нэмэгдүүлэх','Дээд','Солилтын явц'],
 en:['Quantity','Decrease quantity','Increase quantity','Max','Exchange progress'],
 ja:['数量','数量を減らす','数量を増やす','最大','交換の進行'],
 'zh-Hans':['数量','减少数量','增加数量','最大','兑换进度'],
 'zh-Hant':['數量','減少數量','增加數量','最大','兌換進度'],
 es:['Cantidad','Disminuir cantidad','Aumentar cantidad','Máx.','Progreso del canje'],
 id:['Jumlah','Kurangi jumlah','Tambah jumlah','Maks','Progres penukaran'],
 vi:['Số lượng','Giảm số lượng','Tăng số lượng','Tối đa','Tiến độ đổi'],
 th:['จำนวน','ลดจำนวน','เพิ่มจำนวน','สูงสุด','ความคืบหน้าการแลก'],
 pt:['Quantidade','Diminuir quantidade','Aumentar quantidade','Máx.','Progresso da troca'],
 fr:['Quantité','Diminuer la quantité','Augmenter la quantité','Max','Progression de l’échange'],
 ru:['Количество','Уменьшить количество','Увеличить количество','Макс.','Ход обмена'],
};
export function rewardedQuantityCopy(locale:AppLocale){const [quantityLabel,decrease,increase,max,progress]=quantity[locale];return {quantity:quantityLabel,decrease,increase,max,progress};}

/**
 * Stop messages for a run that has already exchanged at least one unit: the "no points were deducted" claim is true only for the
 * stopped ad, and the daily-limit message carries no deduction claim at all. Order: incomplete, unavailable, unsupported,
 * unconfigured, failed, dailyLimit, rateLimited, sessionExpired; the last entry is the stopped-ad sentence, the one before it the joiner.
 */
const afterDone:Record<AppLocale,readonly [string,string,string,string,string,string,string,string,string,string]>={
 ko:['광고 시청이 완료되지 않았어요.','지금은 볼 수 있는 광고가 없어요.','이 기기나 브라우저에서는 광고를 볼 수 없어요.','지금은 광고를 볼 수 없어요.','광고를 불러오지 못했어요.','오늘은 더 교환할 수 없어요.','요청이 많아요. 잠시 후 다시 시도해 주세요.','광고 확인 시간이 지났어요. 다시 시도해 주세요.',' ','멈춘 광고분은 포인트가 차감되지 않았어요.'],
 mn: ['Сурталчилгаа дуусаагүй.','Одоогоор үзэх сурталчилгаа алга.','Энэ төхөөрөмж эсвэл хөтөч дээр сурталчилгаа харуулах боломжгүй.','Одоогоор сурталчилгаа байхгүй.','Сурталчилгааг ачаалж чадсангүй.','Өнөөдөр дахин солих боломжгүй.','Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу.','Сурталчилгааны шалгалтын хугацаа дууссан. Дахин оролдоно уу.',' ','Зогссон сурталчилгаанд оноо хасагдаагүй.'],
 en:['The ad was not completed.','No ad is available right now.','Ads can’t be shown on this device or browser.','Ads aren’t available right now.','The ad couldn’t be loaded.','You can’t exchange any more today.','Too many requests. Please try again shortly.','The ad check expired. Please try again.',' ','No points were deducted for the ad that stopped.'],
 ja:['広告の視聴が完了しませんでした。','現在表示できる広告がありません。','この端末またはブラウザでは広告を表示できません。','現在、広告を表示できません。','広告を読み込めませんでした。','本日はこれ以上交換できません。','リクエストが多すぎます。しばらくしてからもう一度お試しください。','広告の確認期限が切れました。もう一度お試しください。','','中断した広告分のポイントは差し引かれていません。'],
 'zh-Hans':['广告未看完。','目前没有可观看的广告。','此设备或浏览器无法显示广告。','目前无法观看广告。','广告加载失败。','今天无法再兑换。','请求过多，请稍后再试。','广告确认已过期，请重试。','','中断的这次广告未扣除积分。'],
 'zh-Hant':['廣告未看完。','目前沒有可觀看的廣告。','此裝置或瀏覽器無法顯示廣告。','目前無法觀看廣告。','廣告載入失敗。','今天無法再兌換。','請求過多，請稍後再試。','廣告確認已過期，請重試。','','中斷的這次廣告未扣除點數。'],
 es:['El anuncio no se completó.','No hay anuncios disponibles ahora.','Este dispositivo o navegador no puede mostrar anuncios.','Ahora mismo no se pueden ver anuncios.','No se pudo cargar el anuncio.','Hoy no puedes canjear más.','Demasiadas solicitudes. Inténtalo de nuevo en un momento.','La verificación del anuncio caducó. Inténtalo de nuevo.',' ','No se descontaron puntos por el anuncio interrumpido.'],
 id:['Iklan belum selesai.','Belum ada iklan tersedia.','Iklan tidak dapat ditampilkan di perangkat atau browser ini.','Saat ini iklan tidak dapat ditonton.','Iklan gagal dimuat.','Hari ini tidak bisa menukar lagi.','Terlalu banyak permintaan. Coba lagi sebentar lagi.','Verifikasi iklan kedaluwarsa. Coba lagi.',' ','Poin untuk iklan yang terhenti tidak dipotong.'],
 vi:['Quảng cáo chưa xem xong.','Hiện không có quảng cáo.','Thiết bị hoặc trình duyệt này không thể hiển thị quảng cáo.','Hiện không thể xem quảng cáo.','Không tải được quảng cáo.','Hôm nay không thể đổi thêm.','Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.','Xác nhận quảng cáo đã hết hạn. Vui lòng thử lại.',' ','Điểm chưa bị trừ cho quảng cáo bị dừng.'],
 th:['ดูโฆษณาไม่จบ','ขณะนี้ไม่มีโฆษณา','อุปกรณ์หรือเบราว์เซอร์นี้แสดงโฆษณาไม่ได้','ขณะนี้ดูโฆษณาไม่ได้','โหลดโฆษณาไม่สำเร็จ','วันนี้แลกเพิ่มไม่ได้แล้ว','มีคำขอมากเกินไป โปรดลองใหม่ในอีกสักครู่','การยืนยันโฆษณาหมดอายุ โปรดลองใหม่',' ','โฆษณาที่หยุดไปไม่ถูกหักแต้ม'],
 pt:['O anúncio não foi concluído.','Nenhum anúncio disponível agora.','Este dispositivo ou navegador não consegue exibir anúncios.','Não é possível assistir a anúncios agora.','Não foi possível carregar o anúncio.','Hoje não é possível trocar mais.','Muitas solicitações. Tente novamente em instantes.','A verificação do anúncio expirou. Tente novamente.',' ','Nenhum ponto foi descontado pelo anúncio interrompido.'],
 fr:['La publicité n’a pas été terminée.','Aucune publicité disponible pour le moment.','Cet appareil ou ce navigateur ne peut pas afficher de publicité.','Impossible de regarder une publicité pour le moment.','La publicité n’a pas pu être chargée.','Vous ne pouvez plus échanger aujourd’hui.','Trop de demandes. Réessayez dans un instant.','La vérification de la publicité a expiré. Réessayez.',' ','Aucun point n’a été déduit pour la publicité interrompue.'],
 ru:['Реклама не досмотрена.','Сейчас нет доступной рекламы.','На этом устройстве или в этом браузере нельзя показать рекламу.','Сейчас нельзя посмотреть рекламу.','Не удалось загрузить рекламу.','Сегодня больше обменять нельзя.','Слишком много запросов. Повторите чуть позже.','Проверка рекламы истекла. Повторите попытку.',' ','За прерванную рекламу баллы не списаны.'],
};
export type RewardedStopKind='incomplete'|'unavailable'|'unsupported'|'unconfigured'|'failed'|'dailyLimit'|'rateLimited'|'sessionExpired';
const stopOrder:readonly RewardedStopKind[]=['incomplete','unavailable','unsupported','unconfigured','failed','dailyLimit','rateLimited','sessionExpired'];

/** The one place that picks a stop message: the existing text while this run has exchanged nothing, the "already exchanged" variant after. */
export function rewardedStopMessage(locale:AppLocale,kind:RewardedStopKind,done:number,mileage=false):string{
 const base=rewardedExchangeCopy(locale,mileage)[kind];
 if(done<1)return base;
 const row=afterDone[locale],body=row[stopOrder.indexOf(kind)];
 const message=kind==='dailyLimit'?body:body+row[8]+row[9];
 return mileage?toMileage(locale,message):message;
}

/** B13: the 모임 home link to the 덕질 wallet. It only opens the wallet, so it never says exchange (교환 starts only in the 덕질 wallet card). */
const pointsView:Record<AppLocale,string>={ko:'내 마일리지 보기',mn: 'Миний миль үзэх', en:'View my miles',ja:'マイルを見る','zh-Hans':'查看我的里程','zh-Hant':'查看我的里程',es:'Ver mis millas',id:'Lihat mil saya',vi:'Xem dặm của tôi',th:'ดูไมล์ของฉัน',pt:'Ver minhas milhas',fr:'Voir mes miles',ru:'Мои мили'};
export const pointsViewLabel=(locale:AppLocale)=>pointsView[locale];
