import type { AppLocale } from "@/i18n/locales";
import type { PastEventKey, PastEventMetricKind } from "./domain";

type Section = "past" | "watchViral" | "done" | "live" | "shorts" | "brands" | "inquire" | "ad" | "loadError" | "retry" | "showLess" | "instagramAsOf";

const sections: Record<Section, Record<AppLocale, string>> = {
  watchViral: { ko: "바이럴 숏츠 보기", en: "Watch viral shorts", ja: "バイラルショートを見る", "zh-Hans": "观看热门短视频", "zh-Hant": "觀看熱門短影音", es: "Ver shorts virales", id: "Lihat shorts viral", vi: "Xem Shorts lan truyền", th: "ดูคลิปไวรัล", pt: "Ver shorts virais", fr: "Voir les shorts viraux", ru: "Смотреть вирусные шортсы", mn: "Вирал богино бичлэг үзэх" },
  past: { ko: "지난 이벤트", en: "Past events", ja: "過去のイベント", "zh-Hans": "往期活动", "zh-Hant": "往期活動", es: "Eventos anteriores", id: "Event sebelumnya", vi: "Sự kiện đã qua", th: "กิจกรรมที่ผ่านมา", pt: "Eventos anteriores", fr: "Événements passés", ru: "Прошедшие события", mn: "Өмнөх арга хэмжээ" },
  done: { ko: "완료", en: "Ended", ja: "終了", "zh-Hans": "已结束", "zh-Hant": "已結束", es: "Finalizado", id: "Selesai", vi: "Đã kết thúc", th: "สิ้นสุดแล้ว", pt: "Encerrado", fr: "Terminé", ru: "Завершено", mn: "Дууссан" },
  live: { ko: "Live", en: "Live", ja: "Live", "zh-Hans": "Live", "zh-Hant": "Live", es: "Live", id: "Live", vi: "Live", th: "Live", pt: "Live", fr: "Live", ru: "Live", mn: "Live" },
  shorts: { ko: "출연 숏츠·릴스", en: "Creator shorts & reels", ja: "出演ショート・リール", "zh-Hans": "艺人出演短视频", "zh-Hant": "藝人出演短影音", es: "Shorts y reels con creadores", id: "Shorts & reels kreator", vi: "Shorts & reels có creator", th: "คลิปสั้นและรีลที่ครีเอเตอร์ร่วมแสดง", pt: "Shorts e reels com criadores", fr: "Shorts et reels avec les créateurs", ru: "Шортсы и рилсы с креаторами", mn: "Креаторын шортс ба рилс" },
  brands: { ko: "협찬 브랜드", en: "Sponsor brands", ja: "協賛ブランド", "zh-Hans": "赞助品牌", "zh-Hant": "贊助品牌", es: "Marcas patrocinadoras", id: "Brand sponsor", vi: "Thương hiệu tài trợ", th: "แบรนด์ผู้สนับสนุน", pt: "Marcas patrocinadoras", fr: "Marques partenaires", ru: "Бренды-спонсоры", mn: "Ивээн тэтгэгч брэнд" },
  inquire: { ko: "광고·협업 문의", en: "Ads & partnerships", ja: "広告・コラボのお問い合わせ", "zh-Hans": "广告与合作咨询", "zh-Hant": "廣告與合作洽詢", es: "Consultar publicidad", id: "Tanya iklan & kolaborasi", vi: "Liên hệ quảng cáo", th: "ติดต่อลงโฆษณา", pt: "Falar sobre anúncios", fr: "Nous contacter", ru: "Обсудить рекламу", mn: "Сурталчилгааны лавлагаа" },
  ad: { ko: "광고", en: "Ad", ja: "広告", "zh-Hans": "广告", "zh-Hant": "廣告", es: "Publicidad", id: "Iklan", vi: "Quảng cáo", th: "โฆษณา", pt: "Publicidade", fr: "Publicité", ru: "Реклама", mn: "Сурталчилгаа" },
  loadError: { ko: "지난 이벤트를 불러오지 못했어요.", en: "Couldn’t load past events.", ja: "過去のイベントを読み込めませんでした。", "zh-Hans": "无法加载往期活动。", "zh-Hant": "無法載入往期活動。", es: "No se pudieron cargar los eventos anteriores.", id: "Event sebelumnya gagal dimuat.", vi: "Không tải được sự kiện đã qua.", th: "โหลดกิจกรรมที่ผ่านมาไม่ได้", pt: "Não foi possível carregar os eventos anteriores.", fr: "Impossible de charger les événements passés.", ru: "Не удалось загрузить прошедшие события.", mn: "Өмнөх арга хэмжээг ачаалж чадсангүй." },
  retry: { ko: "다시 시도", en: "Try again", ja: "再試行", "zh-Hans": "重试", "zh-Hant": "重試", es: "Reintentar", id: "Coba lagi", vi: "Thử lại", th: "ลองอีกครั้ง", pt: "Tentar novamente", fr: "Réessayer", ru: "Повторить", mn: "Дахин оролдох" },
  showLess: { ko: "접기", en: "Show less", ja: "閉じる", "zh-Hans": "收起", "zh-Hant": "收合", es: "Ver menos", id: "Tampilkan lebih sedikit", vi: "Thu gọn", th: "ย่อ", pt: "Ver menos", fr: "Voir moins", ru: "Свернуть", mn: "Хураах" },
  // 출처 표기(기준일). `{date}` 자리에 2026.11.28.
  instagramAsOf: { ko: "인스타그램 {date} 기준", en: "Instagram counts as of {date}", ja: "Instagramの数値は{date}時点", "zh-Hans": "Instagram 数据截至 {date}", "zh-Hant": "Instagram 數據截至 {date}", es: "Cifras de Instagram al {date}", id: "Angka Instagram per {date}", vi: "Số liệu Instagram tính đến {date}", th: "ตัวเลข Instagram ณ {date}", pt: "Números do Instagram em {date}", fr: "Chiffres Instagram au {date}", ru: "Данные Instagram на {date}", mn: "Instagram-ийн тоо {date}-ны байдлаар" },
};

/** 협찬 브랜드 카드의 한 줄. `{name}` 자리에 출연·협업한 크리에이터 이름. */
const brandRoles: Record<"prize" | "appeared", Record<AppLocale, string>> = {
  prize: { ko: "{name} 이벤트 경품 협찬", en: "Prize sponsor · {name}", ja: "{name}のイベント景品協賛", "zh-Hans": "{name}活动奖品赞助", "zh-Hant": "{name}活動獎品贊助", es: "Premios del evento de {name}", id: "Sponsor hadiah event {name}", vi: "Tài trợ quà sự kiện của {name}", th: "สนับสนุนของรางวัลกิจกรรม {name}", pt: "Prêmios do evento de {name}", fr: "Lots de l’événement de {name}", ru: "Призы события с {name}", mn: "{name}-ын арга хэмжээний шагнал" },
  appeared: { ko: "{name} 출연 광고", en: "Ad featuring {name}", ja: "{name}出演の広告", "zh-Hans": "{name}出演的广告", "zh-Hant": "{name}出演的廣告", es: "Anuncio con {name}", id: "Iklan dengan {name}", vi: "Quảng cáo có {name}", th: "โฆษณาที่ {name} ร่วมแสดง", pt: "Anúncio com {name}", fr: "Publicité avec {name}", ru: "Реклама с {name}", mn: "{name} оролцсон сурталчилгаа" },
};
export function sponsorBrandRole(locale: AppLocale, role: "prize" | "appeared", name: string) {
  return brandRoles[role][locale].replace("{name}", name);
}

/**
 * 홈 광고와 같은 브랜드 원문 한 줄(칠사 공식 사이트 상품명 '깊은 볼캡'·구역 제목 'SIGNATURE BALL CAP').
 * 한국어 밖은 홈 광고 영어판과 같은 브랜드 영어 원문을 그대로 둔다.
 */
const signatureBallCaps = "Signature Ball Caps";
const brandLines: Record<"chillsa", Record<AppLocale, string>> = {
  chillsa: { ko: "깊게 쓰는 시그니처 볼캡", en: signatureBallCaps, ja: signatureBallCaps, "zh-Hans": signatureBallCaps, "zh-Hant": signatureBallCaps, es: signatureBallCaps, id: signatureBallCaps, vi: signatureBallCaps, th: signatureBallCaps, pt: signatureBallCaps, fr: signatureBallCaps, ru: signatureBallCaps, mn: signatureBallCaps },
};
export function sponsorBrandLine(locale: AppLocale, key: string) {
  return key in brandLines ? brandLines[key as keyof typeof brandLines][locale] : null;
}

export function pastEventsText(locale: AppLocale, key: Section) {
  return sections[key][locale];
}

/** `{n}` 앞뒤 글. 수는 화면이 크게 따로 그린다. 복수형이 갈리는 언어는 `이름: 수` 꼴. */
const metrics: Record<PastEventMetricKind, Record<AppLocale, string>> = {
  entrants: { ko: "응모 {n}명", en: "Entrants {n}", ja: "応募 {n}人", "zh-Hans": "报名 {n}人", "zh-Hant": "報名 {n}人", es: "Inscritos {n}", id: "Pendaftar {n}", vi: "Đăng ký {n}", th: "ลงสมัคร {n} คน", pt: "Inscritos {n}", fr: "Inscrits {n}", ru: "Участники {n}", mn: "Бүртгүүлсэн {n}" },
  participants: { ko: "참여 {n}명", en: "Participants {n}", ja: "参加 {n}人", "zh-Hans": "参与 {n}人", "zh-Hant": "參與 {n}人", es: "Participantes {n}", id: "Peserta {n}", vi: "Tham gia {n}", th: "ผู้ร่วม {n} คน", pt: "Participantes {n}", fr: "Participants {n}", ru: "Участники {n}", mn: "Оролцогч {n}" },
  likes: { ko: "좋아요 {n}", en: "Likes {n}", ja: "いいね {n}", "zh-Hans": "点赞 {n}", "zh-Hant": "按讚 {n}", es: "Me gusta {n}", id: "Suka {n}", vi: "Lượt thích {n}", th: "ถูกใจ {n}", pt: "Curtidas {n}", fr: "J’aime {n}", ru: "Лайки {n}", mn: "Таалагдсан {n}" },
  winners: { ko: "당첨 {n}명", en: "Winners {n}", ja: "当選 {n}人", "zh-Hans": "中奖 {n}人", "zh-Hant": "中獎 {n}人", es: "Ganadores {n}", id: "Pemenang {n}", vi: "Trúng thưởng {n}", th: "ผู้โชคดี {n} คน", pt: "Ganhadores {n}", fr: "Gagnants {n}", ru: "Победители {n}", mn: "Ялагч {n}" },
  guests: { ko: "참석 {n}명", en: "Attendees {n}", ja: "参加 {n}人", "zh-Hans": "出席 {n}人", "zh-Hant": "出席 {n}人", es: "Asistentes {n}", id: "Peserta {n}", vi: "Tham dự {n} người", th: "ผู้เข้าร่วม {n} คน", pt: "Participantes {n}", fr: "Participants {n}", ru: "Участники {n}", mn: "Оролцогч {n}" },
  instagramLikes: { ko: "인스타 좋아요 {n}", en: "Instagram likes {n}", ja: "Instagramいいね {n}", "zh-Hans": "Instagram点赞 {n}", "zh-Hant": "Instagram按讚 {n}", es: "Likes en Instagram {n}", id: "Suka Instagram {n}", vi: "Thích Instagram {n}", th: "ถูกใจ Instagram {n}", pt: "Curtidas no Instagram {n}", fr: "J’aime Instagram {n}", ru: "Лайки Instagram {n}", mn: "Instagram таалагдсан {n}" },
  instagramComments: { ko: "댓글 {n}", en: "Comments {n}", ja: "コメント {n}", "zh-Hans": "评论 {n}", "zh-Hant": "留言 {n}", es: "Comentarios {n}", id: "Komentar {n}", vi: "Bình luận {n}", th: "ความคิดเห็น {n}", pt: "Comentários {n}", fr: "Commentaires {n}", ru: "Комментарии {n}", mn: "Сэтгэгдэл {n}" },
};

export function pastEventMetricParts(locale: AppLocale, kind: PastEventMetricKind): [string, string] {
  const [before = "", after = ""] = metrics[kind][locale].split("{n}");
  return [before, after];
}

/** 1만 이상은 `16K` (DESIGN.md 참여 수). */
export function formatEventCount(value: number) {
  return new Intl.NumberFormat("en", value >= 10_000 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(value);
}

export function pastEventMetricText(locale: AppLocale, kind: PastEventMetricKind, value: number) {
  return metrics[kind][locale].replace("{n}", formatEventCount(value));
}

const eventTitles: Record<PastEventKey, Record<AppLocale, string>> = {
  "signup-raffle": { ko: "신규 가입 US$400 이벤트", en: "New member US$400 giveaway", ja: "新規登録 US$400イベント", "zh-Hans": "新会员 US$400 活动", "zh-Hant": "新會員 US$400 活動", es: "Sorteo de US$400 para nuevos miembros", id: "Event US$400 untuk anggota baru", vi: "Sự kiện US$400 cho thành viên mới", th: "กิจกรรมสมาชิกใหม่ US$400", pt: "Sorteio de US$400 para novos membros", fr: "Tirage de US$400 pour les nouveaux membres", ru: "Розыгрыш US$400 для новых участников", mn: "Шинэ гишүүдийн US$400 тэмцээн" },
  "elina-banksy": { ko: "엘리나 × 뱅크시", en: "Elina × Banksy", ja: "エリナ × バンクシー", "zh-Hans": "Elina × Banksy", "zh-Hant": "Elina × Banksy", es: "Elina × Banksy", id: "Elina × Banksy", vi: "Elina × Banksy", th: "Elina × Banksy", pt: "Elina × Banksy", fr: "Elina × Banksy", ru: "Elina × Banksy", mn: "Elina × Banksy" },
  runmusic: { ko: "RUN&MUSIC 안동", en: "RUN&MUSIC Andong", ja: "RUN&MUSIC 安東", "zh-Hans": "RUN&MUSIC 安东", "zh-Hant": "RUN&MUSIC 安東", es: "RUN&MUSIC Andong", id: "RUN&MUSIC Andong", vi: "RUN&MUSIC Andong", th: "RUN&MUSIC อันดง", pt: "RUN&MUSIC Andong", fr: "RUN&MUSIC Andong", ru: "RUN&MUSIC в Андоне", mn: "RUN&MUSIC Андон" },
  "kyaa-wave": { ko: "kyaa wave", en: "kyaa wave", ja: "kyaa wave", "zh-Hans": "kyaa wave", "zh-Hant": "kyaa wave", es: "kyaa wave", id: "kyaa wave", vi: "kyaa wave", th: "kyaa wave", pt: "kyaa wave", fr: "kyaa wave", ru: "kyaa wave", mn: "kyaa wave" },
  "kyaa-wave-fanpage": { ko: "kyaa wave 팬페이지 미션", en: "kyaa wave fan page missions", ja: "kyaa wave ファンページミッション", "zh-Hans": "kyaa wave 粉丝页任务", "zh-Hant": "kyaa wave 粉絲頁任務", es: "Misiones de kyaa wave", id: "Misi fan page kyaa wave", vi: "Nhiệm vụ fan page kyaa wave", th: "ภารกิจแฟนเพจ kyaa wave", pt: "Missões da kyaa wave", fr: "Missions fan page kyaa wave", ru: "Задания фан-страницы kyaa wave", mn: "kyaa wave фэн хуудасны даалгавар" },
  "x-open": { ko: "X 오픈 이벤트", en: "X opening event", ja: "Xオープンイベント", "zh-Hans": "X 开通活动", "zh-Hant": "X 開通活動", es: "Evento de estreno en X", id: "Event pembukaan X", vi: "Sự kiện mở X", th: "กิจกรรมเปิด X", pt: "Evento de estreia no X", fr: "Événement de lancement sur X", ru: "Запуск аккаунта в X", mn: "X нээлтийн арга хэмжээ" },
  "fanpage-likes": { ko: "창하·엘리나·유나 좋아요", en: "Likes for Changha, Elina & Yuna", ja: "チャンハ・エリナ・ユナにいいね", "zh-Hans": "为 Changha、Elina、Yuna 点赞", "zh-Hant": "為 Changha、Elina、Yuna 按讚", es: "Likes a Changha, Elina y Yuna", id: "Suka untuk Changha, Elina & Yuna", vi: "Thả tim Changha, Elina và Yuna", th: "ถูกใจ Changha, Elina และ Yuna", pt: "Curtidas para Changha, Elina e Yuna", fr: "J’aime pour Changha, Elina et Yuna", ru: "Лайки для Changha, Elina и Yuna", mn: "Changha, Elina, Yuna-д таалагдсан" },
};

/**
 * 공지 화면 제목 아래 한 줄. 그 행사의 공지 본문에 없는 것만 둔다(티켓 판매처, 장소).
 * 경품 수량·당첨 수는 공지 본문이 이미 적고 있어 여기에 두지 않는다(제보 199410 4회차, 같은 내용 반복 금지).
 */
const eventDetails: Partial<Record<PastEventKey, Record<AppLocale, string>>> = {
  runmusic: { ko: "티켓 로컬바이브", en: "Tickets by Local Vibe", ja: "チケット Local Vibe", "zh-Hans": "售票 Local Vibe", "zh-Hant": "售票 Local Vibe", es: "Entradas con Local Vibe", id: "Tiket oleh Local Vibe", vi: "Vé qua Local Vibe", th: "บัตรโดย Local Vibe", pt: "Ingressos Local Vibe", fr: "Billets Local Vibe", ru: "Билеты Local Vibe", mn: "Тасалбар Local Vibe" },
  "kyaa-wave": { ko: "서울 용산 Dragon Hill Lodge", en: "Dragon Hill Lodge, Yongsan, Seoul", ja: "ソウル龍山 Dragon Hill Lodge", "zh-Hans": "首尔龙山 Dragon Hill Lodge", "zh-Hant": "首爾龍山 Dragon Hill Lodge", es: "Dragon Hill Lodge, Yongsan, Seúl", id: "Dragon Hill Lodge, Yongsan, Seoul", vi: "Dragon Hill Lodge, Yongsan, Seoul", th: "Dragon Hill Lodge ยงซาน โซล", pt: "Dragon Hill Lodge, Yongsan, Seul", fr: "Dragon Hill Lodge, Yongsan, Séoul", ru: "Dragon Hill Lodge, Йонсан, Сеул", mn: "Dragon Hill Lodge, Ёнсан, Сөүл" },
};

export function pastEventTitle(locale: AppLocale, key: PastEventKey) {
  return eventTitles[key][locale];
}

export function pastEventDetail(locale: AppLocale, key: PastEventKey) {
  return eventDetails[key]?.[locale] ?? null;
}

/** `2026.10.22` 또는 `2026.09.18 – 10.07`. */
export function pastEventDates(startsOn: string, endsOn: string) {
  const dotted = (value: string) => value.replaceAll("-", ".");
  return startsOn === endsOn ? dotted(startsOn) : `${dotted(startsOn)} – ${dotted(endsOn).slice(5)}`;
}
