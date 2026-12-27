import type {AppLocale} from '@/i18n/locales';
import {capsuleCopy} from '@/features/group-capsule/copy';
import {raffleCopy} from '@/features/group-raffle/copy';
import {groupEarningsCopy} from '@/features/groups/ui/group-earnings-copy';
import {messages as ticketNames} from '@/i18n/catalogs/features__tickets__ui__fan-ticket-history-screen';
import {additionalLocales} from '@/i18n/messages';
import {activityLabel} from '@/features/dukjil-guide/ui/guide-copy';
import type {GuideActivityKey} from '@/features/dukjil-guide/domain/guide-model';
import {walletCopy} from './copy';
import {dukjilText} from '@/features/dukjil/ui/dukjil-copy';
import {fanTierName} from '@/features/rewards/domain/fan-stage';
/** Detail the history API adds for 덕질 rows: which activity earned the points, and why a correction took them back. */
/** pageName: the fan page of a check-in row (F5), so check-ins on several pages the same day read apart; absent on an older database. */
/** tier: the tier a tier_bonus row was paid for (B3), present on those rows only. */
export type WalletHistoryDetail={actionKey?:string|null;correctionReason?:string|null;pageName?:string|null;tier?:'Silver'|'Gold'|'Platinum'|'Diamond'|null};
const GUIDE_ACTIVITIES:ReadonlySet<string>=new Set<GuideActivityKey>(['post','comment','reaction','share','invite','quiz','subscription','live_reserve','live_attend','survey','mission','event_checkin','event_review','proof']);
// The invited friend's own reward (dukjil action invite_friend, 100 P when the friend finishes the entry review); the inviter's reward is `invite`.
const invitedFriend:Record<AppLocale,string>={ko:'초대로 가입',mn: 'Урилгаар нэгдсэн', en:'Joined by invitation',ja:'招待で参加','zh-Hans':'通过邀请加入','zh-Hant':'透過邀請加入',es:'Unirse por invitación',id:'Bergabung lewat undangan',vi:'Tham gia nhờ lời mời',th:'เข้าร่วมผ่านคำเชิญ',pt:'Entrada por convite',fr:'Inscription sur invitation',ru:'Вступление по приглашению'};
// B3 payouts: today's cheer for the favorite, the approved Instagram repost, the tier bonus, and an operator's take-back of a repost.
const b3={
 cheer:{ko:'오늘 응원',mn: "Өнөөдрийн дэмжлэг", en:"Today's cheer",ja:'今日の応援','zh-Hans':'今日应援','zh-Hant':'今日應援',es:'Apoyo de hoy',id:'Dukungan hari ini',vi:'Cổ vũ hôm nay',th:'เชียร์วันนี้',pt:'Apoio de hoje',fr:'Soutien du jour',ru:'Поддержка дня'},
 repost:{ko:'인스타 리포스트',mn: 'Instagram репост', en:'Instagram repost',ja:'インスタのリポスト','zh-Hans':'Instagram 转发','zh-Hant':'Instagram 轉發',es:'Republicación en Instagram',id:'Repost Instagram',vi:'Đăng lại trên Instagram',th:'รีโพสต์ Instagram',pt:'Repost no Instagram',fr:'Republication Instagram',ru:'Репост в Instagram'},
 repostReclaimed:{ko:'리포스트 회수',mn: 'Буцаан авсан: репост', en:'Reclaimed: repost',ja:'リポストの回収','zh-Hans':'转发奖励已收回','zh-Hant':'轉發獎勵已收回',es:'Retirado: republicación',id:'Ditarik: repost',vi:'Thu hồi: đăng lại',th:'เรียกคืน: รีโพสต์',pt:'Retirado: repost',fr:'Repris : republication',ru:'Возвращено: репост'},
 tierBonus:{ko:(t:string)=>`${t} 달성 보너스`,mn: (t:string)=>`${t} зэрэглэлийн урамшуулал`, en:(t:string)=>`${t} tier bonus`,ja:(t:string)=>`${t}達成ボーナス`,'zh-Hans':(t:string)=>`${t}达成奖励`,'zh-Hant':(t:string)=>`${t}達成獎勵`,es:(t:string)=>`Bono por llegar a ${t}`,id:(t:string)=>`Bonus mencapai ${t}`,vi:(t:string)=>`Thưởng đạt hạng ${t}`,th:(t:string)=>`โบนัสถึงระดับ ${t}`,pt:(t:string)=>`Bônus por chegar a ${t}`,fr:(t:string)=>`Bonus niveau ${t}`,ru:(t:string)=>`Бонус за уровень ${t}`},
} satisfies Record<string,Record<AppLocale,string|((tier:string)=>string)>>;
// Social actions that pay 1 point (dukjil_action_log action keys written by record_social_earn), the ad banner click
// (record_ad_click_reward), and opening a post or a chat room and talking in it (record_view_room_earn).
const social:Record<string,Record<AppLocale,string>>={
 post_view:{ko:'게시물 보기',mn:'Нийтлэл үзэх',en:'Post viewed',ja:'投稿の閲覧','zh-Hans':'浏览帖子','zh-Hant':'瀏覽貼文',es:'Publicación vista',id:'Melihat postingan',vi:'Xem bài viết',th:'ดูโพสต์',pt:'Publicação vista',fr:'Publication consultée',ru:'Просмотр публикации'},
 room_enter:{ko:'채팅방 입장',mn:'Чатын өрөөнд орох',en:'Chat room visit',ja:'チャットルーム入室','zh-Hans':'进入聊天室','zh-Hant':'進入聊天室',es:'Entrada al chat',id:'Masuk ruang obrolan',vi:'Vào phòng chat',th:'เข้าห้องแชต',pt:'Entrada na sala de chat',fr:'Entrée dans le salon',ru:'Вход в чат-комнату'},
 room_chat:{ko:'채팅방 대화',mn:'Чатын өрөөний мессеж',en:'Chat room message',ja:'チャットルームの会話','zh-Hans':'聊天室发言','zh-Hant':'聊天室發言',es:'Mensaje en el chat',id:'Pesan ruang obrolan',vi:'Tin nhắn trong phòng chat',th:'ข้อความในห้องแชต',pt:'Mensagem na sala de chat',fr:'Message dans le salon',ru:'Сообщение в чат-комнате'},
 ad_click:{ko:'광고 클릭',mn:'Сурталчилгаанд дарсан',en:'Ad click',ja:'広告クリック','zh-Hans':'点击广告','zh-Hant':'點擊廣告',es:'Clic en anuncio',id:'Klik iklan',vi:'Nhấp quảng cáo',th:'คลิกโฆษณา',pt:'Clique em anúncio',fr:'Clic sur une publicité',ru:'Переход по рекламе'},
 brand_click:{ko:'브랜드 링크 방문',mn:'Брэндийн холбоосоор зочилсон',en:'Brand link visit',ja:'ブランドリンク訪問','zh-Hans':'访问品牌链接','zh-Hant':'造訪品牌連結',es:'Visita a una marca',id:'Kunjungan tautan merek',vi:'Mở liên kết thương hiệu',th:'เปิดลิงก์แบรนด์',pt:'Visita a uma marca',fr:'Visite d’une marque',ru:'Переход по ссылке бренда'},
 friend_add:{ko:'친구 추가',mn:'Найз нэмсэн',en:'Friend added',ja:'友だち追加','zh-Hans':'添加好友','zh-Hant':'加入好友',es:'Amistad añadida',id:'Tambah teman',vi:'Kết bạn',th:'เพิ่มเพื่อน',pt:'Amizade adicionada',fr:'Ami ajouté',ru:'Добавление в друзья'},
 chat:{ko:'대화',mn:'Чат',en:'Chat',ja:'トーク','zh-Hans':'聊天','zh-Hant':'聊天',es:'Chat',id:'Obrolan',vi:'Trò chuyện',th:'แชต',pt:'Conversa',fr:'Discussion',ru:'Чат'},
 comment_like:{ko:'댓글 좋아요',mn:'Сэтгэгдэлд таалагдсан',en:'Comment like',ja:'コメントへのいいね','zh-Hans':'点赞评论','zh-Hant':'留言按讚',es:'Me gusta en un comentario',id:'Suka komentar',vi:'Thích bình luận',th:'ถูกใจคอมเมนต์',pt:'Curtida em comentário',fr:"J'aime sur un commentaire",ru:'Лайк комментария'},
 comment_reply:{ko:'답글',mn:'Хариулах',en:'Reply',ja:'返信','zh-Hans':'回复','zh-Hant':'回覆',es:'Respuesta',id:'Balasan',vi:'Trả lời',th:'ตอบกลับ',pt:'Resposta',fr:'Réponse',ru:'Ответ'},
};
// Reclaimed points after a post/comment is deleted or hidden (dukjil_point_corrections.void_reason content_deleted / content_hidden).
const reclaimed={
 post:{ko:'글 삭제로 회수',mn: 'Буцаан авсан: нийтлэл устсан', en:'Reclaimed: post deleted',ja:'投稿の削除により回収','zh-Hans':'因删除帖子而收回','zh-Hant':'因刪除貼文而收回',es:'Retirado por eliminar la publicación',id:'Ditarik karena postingan dihapus',vi:'Thu hồi do xóa bài viết',th:'ถูกเรียกคืนเพราะลบโพสต์',pt:'Retirado por exclusão da publicação',fr:'Repris suite à la suppression de la publication',ru:'Возвращено из-за удаления публикации'},
 comment:{ko:'댓글 삭제로 회수',mn: 'Буцаан авсан: сэтгэгдэл устсан', en:'Reclaimed: comment deleted',ja:'コメントの削除により回収','zh-Hans':'因删除评论而收回','zh-Hant':'因刪除留言而收回',es:'Retirado por eliminar el comentario',id:'Ditarik karena komentar dihapus',vi:'Thu hồi do xóa bình luận',th:'ถูกเรียกคืนเพราะลบคอมเมนต์',pt:'Retirado por exclusão do comentário',fr:'Repris suite à la suppression du commentaire',ru:'Возвращено из-за удаления комментария'},
 hidden:{ko:'숨김 처리로 회수',mn: 'Буцаан авсан: агуулга нуугдсан', en:'Reclaimed: content hidden',ja:'非表示により回収','zh-Hans':'因内容被隐藏而收回','zh-Hant':'因內容被隱藏而收回',es:'Retirado por ocultar el contenido',id:'Ditarik karena konten disembunyikan',vi:'Thu hồi do nội dung bị ẩn',th:'ถูกเรียกคืนเพราะเนื้อหาถูกซ่อน',pt:'Retirado por ocultação do conteúdo',fr:'Repris car le contenu a été masqué',ru:'Возвращено из-за скрытия контента'},
} satisfies Record<string,Record<AppLocale,string>>;
// Same names the ticket history screen already shows for these earning sources (ko/en inline, other locales from its catalog).
const names={
 chemiReward:{ko:'케미 게임 보상',mn:'Кэми тоглоомын шагнал',en:'Chemi game reward',ja:'ケミゲーム報酬','zh-Hans':'化学反应游戏奖励','zh-Hant':'化學反應遊戲獎勵',es:'Recompensa del juego Chemi',id:'Hadiah gim Chemi',vi:'Thưởng trò chơi Chemi',th:'รางวัลเกม Chemi',pt:'Recompensa do jogo Chemi',fr:'Récompense du jeu Chemi',ru:'Награда за игру Chemi'},
 chemiAsk:{ko:'케미 추가 질문',mn:'Кэмигийн нэмэлт асуулт',en:'Extra Chemi question',ja:'ケミの追加質問','zh-Hans':'化学反应追加提问','zh-Hant':'化學反應追加提問',es:'Pregunta extra de Chemi',id:'Pertanyaan tambahan Chemi',vi:'Câu hỏi thêm trong Chemi',th:'คำถามเพิ่มเติมใน Chemi',pt:'Pergunta extra no Chemi',fr:'Question supplémentaire dans Chemi',ru:'Дополнительный вопрос в Chemi'},
 chemiNewYear:{ko:'새해 달별 풀이',mn:'Шинэ оны сарын зурхай',en:'New Year monthly reading',ja:'新年の月ごとの運勢','zh-Hans':'新年逐月运势','zh-Hant':'新年逐月運勢',es:'Lectura mensual de Año Nuevo',id:'Ramalan bulanan Tahun Baru',vi:'Vận may theo tháng năm mới',th:'ดวงรายเดือนปีใหม่',pt:'Leitura mensal de Ano-Novo',fr:'Lecture mensuelle du Nouvel An',ru:'Прогноз по месяцам на Новый год'},
 donationVote:{ko:'기부 투표',mn:'Хандивын санал',en:'Donation vote',ja:'寄付投票','zh-Hans':'捐赠投票','zh-Hant':'捐贈投票',es:'Voto de donación',id:'Suara donasi',vi:'Bình chọn quyên góp',th:'โหวตบริจาค',pt:'Voto de doação',fr:'Vote de don',ru:'Голос за пожертвование'},
 support:{ko:'응원',mn:'Дэмжлэг',en:'Support',ja:'応援','zh-Hans':'应援','zh-Hant':'應援',es:'Apoyo',id:'Dukungan',vi:'Ủng hộ',th:'การสนับสนุน',pt:'Apoio',fr:'Soutien',ru:'Поддержка'},
 dateReading:{'ko':'다른 날짜 운세',mn: 'Өөр өдрийн мэргэ', 'en':'Fortune for another date','ja':'別の日の運勢','zh-Hans':'其他日期的运势','zh-Hant':'其他日期的運勢','es':'Horóscopo de otra fecha','id':'Ramalan untuk tanggal lain','vi':'Vận may ngày khác','th':'ดวงชะตาวันอื่น','pt':'Horóscopo de outra data','fr':'Horoscope pour une autre date','ru':'Гороскоп на другую дату'},
 goodDayReading:{ko:'좋은 날 찾기',mn:'Сайн өдөр хайх',en:'Find a good day',ja:'良い日を探す','zh-Hans':'找好日子','zh-Hant':'找好日子',es:'Buscar un buen día',id:'Cari hari baik',vi:'Tìm ngày tốt',th:'หาวันดี',pt:'Encontrar um bom dia',fr:'Trouver un bon jour',ru:'Найти удачный день'},
 playRefund:{'ko':'게임 추가 판 환불',mn: 'Нэмэлт тоглолтын буцаалт', 'en':'Extra round refund','ja':'追加プレイの返金','zh-Hans':'额外游戏局退款','zh-Hant':'額外遊戲局退款','es':'Reembolso de partida extra','id':'Pengembalian mileage ronde tambahan','vi':'Hoàn dặm lượt chơi thêm','th':'คืนไมล์รอบเกมเพิ่มเติม','pt':'Reembolso da rodada extra','fr':'Remboursement de partie supplémentaire','ru':'Возврат за дополнительную игру'},
 extraPlay:{'ko':'게임 추가 판',mn: 'Нэмэлт тоглолт', 'en':'Extra game round','ja':'ゲームの追加プレイ','zh-Hans':'额外游戏局','zh-Hant':'額外遊戲局','es':'Partida extra','id':'Ronde tambahan','vi':'Lượt chơi thêm','th':'รอบเกมเพิ่มเติม','pt':'Rodada extra','fr':'Partie supplémentaire','ru':'Дополнительная игра'},
 verification:{ko:'팬 인증',mn: 'Фэн баталгаажуулалт', en:'Fan verification',...additionalLocales(l=>ticketNames.mcb885a4cb68b[l])},
 liveReservation:{ko:'LIVE 예약',mn: 'LIVE захиалга', en:'LIVE reservation',...additionalLocales(l=>ticketNames.m09bcaad5a36b[l])},
 liveAttendance:{ko:'LIVE 출석',mn: 'LIVE ирц', en:'LIVE attendance',...additionalLocales(l=>ticketNames.m7ec41b9e944f[l])},
 missionDone:{ko:'덕질 완료',mn: 'Даалгавар дууссан', en:'Mission completed',...additionalLocales(l=>ticketNames.maa10a34c3969[l])},
 journeyDone:{ko:'여정 완료',mn: 'Аялал дууссан', en:'Journey completed',...additionalLocales(l=>ticketNames.m3f0d9491846e[l])},
 refund:{ko:'응모권 환급',mn: 'Тасалбарын буцаалт', en:'Ticket refund',...additionalLocales(l=>ticketNames.m17cce492b47c[l])},
 certified:{ko:'인증 완료',mn: 'Баталгаажуулалт зөвшөөрөгдсөн', en:'Verification approved',...additionalLocales(l=>ticketNames.ma46534c28efb[l])},
} satisfies Record<string,Record<AppLocale,string>>;
/** Name of an activity-based row; null while the activity is unknown (older rows, cheer, new keys) so the caller keeps its generic name. */
function activityName(locale:AppLocale,actionKey:string|null|undefined):string|null {
 if(actionKey==='checkin')return walletCopy(locale).attendance;
 if(actionKey==='invite_friend')return invitedFriend[locale];
 if(actionKey==='cheer')return b3.cheer[locale];
 if(actionKey==='insta_repost')return b3.repost[locale];
 if(actionKey&&Object.hasOwn(social,actionKey))return social[actionKey][locale];
 return actionKey&&GUIDE_ACTIVITIES.has(actionKey)?activityLabel(locale,actionKey as GuideActivityKey):null;
}
export function walletHistoryLabel(locale:AppLocale,sourceType:string,detail:WalletHistoryDetail={}):string|null {
 if(sourceType==='donation_vote')return names.donationVote[locale];
 if(sourceType==='chemi_reward')return names.chemiReward[locale];
 if(sourceType==='chemi_ask_extra')return names.chemiAsk[locale];
 if(sourceType==='chemi_newyear_month')return names.chemiNewYear[locale];
 if(sourceType==='support'||sourceType==='group_support')return names.support[locale];
 if(sourceType==='correction')return groupEarningsCopy(locale).statuses.corrected;
 if(sourceType==='chemi_game_extra')return names.extraPlay[locale];
 if(sourceType==='chemi_game_refund'||sourceType==='terms_refund_20261201')return names.playRefund[locale];
 if(sourceType==='chemi_date')return names.dateReading[locale];
 if(sourceType==='chemi_goodday')return names.goodDayReading[locale];
 if(sourceType==='dukjil_correction'){
  if(detail.correctionReason==='insta_repost_revoked')return b3.repostReclaimed[locale];
  if(detail.correctionReason==='content_hidden')return reclaimed.hidden[locale];
  if(detail.correctionReason==='content_deleted'&&detail.actionKey==='comment')return reclaimed.comment[locale];
  if(detail.correctionReason==='content_deleted'&&detail.actionKey==='post')return reclaimed.post[locale];
  return groupEarningsCopy(locale).statuses.corrected;
 }
 if(sourceType==='dukjil_proof')return activityName(locale,'proof');
 if(sourceType==='dukjil_action'&&detail.actionKey==='tier_bonus'&&detail.tier)return b3.tierBonus[locale](fanTierName(locale,detail.tier));
 if(sourceType==='dukjil_action'&&detail.actionKey==='checkin'&&detail.pageName)return dukjilText(locale,'dukjilPageTitle',[detail.pageName]);
 if(sourceType==='dukjil_action'){const named=activityName(locale,detail.actionKey);if(named)return named;}
 if(sourceType==='group_check_in')return walletCopy(locale).attendance;
 if(sourceType==='group_exchange')return walletCopy(locale).exchange;
 if(sourceType==='group_capsule')return capsuleCopy(locale).title;
 if(sourceType==='group_raffle_entry'||sourceType==='benefit_entry')return raffleCopy(locale).enter;
 if(sourceType==='group_raffle_refund'||sourceType==='benefit_entry_refund')return names.refund[locale];
 if(sourceType==='passport_verification')return names.verification[locale];
 if(sourceType==='live_reservation')return names.liveReservation[locale];
 if(sourceType==='live_attendance')return names.liveAttendance[locale];
 if(sourceType==='mission_completion')return names.missionDone[locale];
 if(sourceType==='journey_completion')return names.journeyDone[locale];
 if(sourceType==='manual_certification')return names.certified[locale];
 if(sourceType==='group_mission')return groupEarningsCopy(locale).kinds.mission;
 if(sourceType==='fan_activity_reward'||sourceType==='activity'||sourceType==='dukjil_action'||sourceType==='live_participation')return groupEarningsCopy(locale).kinds.activity;
 if(sourceType==='exchange'||sourceType==='fan_point_exchange')return walletCopy(locale).exchange;
 return null;
}
