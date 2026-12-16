import type { AppLocale } from "../locales";

/**
 * 래플 마감 뒤(RAFFLE-AFTERCARE-1129): 기다림(12/14~18)·발표 뒤 화면, 홈 배너·MY 줄, 미당첨 결과의 다음 행동.
 * 13개 언어를 모두 직접 쓴다(래플 긴 문구 표는 ko·en만 있어 다른 언어는 영어로 보였다).
 * `{date}`는 화면이 그 언어로 찍은 날짜(예: 12월 18일)다. 발표 시각은 한국 시간이라 화면에서 `KST`를 붙인다.
 */
export const raffleAftercareKeys = ["ended", "announce", "check", "mine", "chances", "times", "entered", "pickBias", "luckyEnter", "closedShort", "bannerWait", "myAnnounce", "resultTitle", "resultWon", "resultLost", "resultClaim", "resultClaimCta", "preparing"] as const;
export type RaffleAftercareKey = (typeof raffleAftercareKeys)[number];
type Copy = Record<RaffleAftercareKey, string>;

export const raffleAftercare = {
  ko: { ended: "응모가 마감됐어요", announce: "결과 발표", check: "결과 확인", mine: "내 응모", chances: "당첨 기회", times: "{n}회", entered: "응모 완료", pickBias: "최애 고르기", luckyEnter: "럭키드로우 응모", closedShort: "응모 마감", bannerWait: "결과 발표 {date}", myAnnounce: "발표 {date}", resultTitle: "래플 결과", resultWon: "US${usd} 당첨", resultLost: "이번에는 당첨되지 않았어요", resultClaim: "가입 이메일로 수령 안내를 보내 드려요", resultClaimCta: "수령 안내 보기", preparing: "결과를 준비하고 있어요" },
  en: { ended: "This raffle has ended", announce: "Results", check: "See my result", mine: "Your entry", chances: "Chances", times: "{n}", entered: "Entered", pickBias: "Pick your favorite", luckyEnter: "Enter Lucky Draw", closedShort: "Entries closed", bannerWait: "Results {date}", myAnnounce: "Results {date}", resultTitle: "Raffle result", resultWon: "You won US${usd}", resultLost: "Not a winner this time", resultClaim: "We'll send how to claim it to your sign-up email", resultClaimCta: "How to claim", preparing: "Results are being prepared" },
  ja: { ended: "応募は締め切りました", announce: "結果発表", check: "結果を見る", mine: "私の応募", chances: "当選チャンス", times: "{n}回", entered: "応募済み", pickBias: "推しを選ぶ", luckyEnter: "ラッキードローに応募", closedShort: "応募終了", bannerWait: "結果発表 {date}", myAnnounce: "発表 {date}", resultTitle: "ラッフル結果", resultWon: "US${usd} 当選", resultLost: "今回は当選しませんでした", resultClaim: "登録メールアドレスに受け取り案内をお送りします", resultClaimCta: "受け取り案内を見る", preparing: "結果を準備しています" },
  "zh-Hans": { ended: "报名已截止", announce: "结果公布", check: "查看结果", mine: "我的报名", chances: "中奖机会", times: "{n} 次", entered: "已报名", pickBias: "选择你的本命", luckyEnter: "参加幸运抽奖", closedShort: "报名截止", bannerWait: "结果公布 {date}", myAnnounce: "公布 {date}", resultTitle: "抽奖结果", resultWon: "中奖 US${usd}", resultLost: "这次没有中奖", resultClaim: "我们会将领奖说明发送到您的注册邮箱", resultClaimCta: "查看领奖说明", preparing: "正在准备结果" },
  "zh-Hant": { ended: "報名已截止", announce: "結果公布", check: "查看結果", mine: "我的報名", chances: "中獎機會", times: "{n} 次", entered: "已報名", pickBias: "選擇你的本命", luckyEnter: "參加幸運抽獎", closedShort: "報名截止", bannerWait: "結果公布 {date}", myAnnounce: "公布 {date}", resultTitle: "抽獎結果", resultWon: "中獎 US${usd}", resultLost: "這次沒有中獎", resultClaim: "我們會將領獎說明寄到您的註冊信箱", resultClaimCta: "查看領獎說明", preparing: "正在準備結果" },
  es: { ended: "El sorteo ha terminado", announce: "Resultados", check: "Ver mi resultado", mine: "Tu participación", chances: "Oportunidades", times: "{n}", entered: "Participas", pickBias: "Elige a tu favorito", luckyEnter: "Participar en Lucky Draw", closedShort: "Inscripción cerrada", bannerWait: "Resultados el {date}", myAnnounce: "Resultados {date}", resultTitle: "Resultado del sorteo", resultWon: "Ganaste US${usd}", resultLost: "Esta vez no has ganado", resultClaim: "Te enviaremos cómo reclamarlo a tu correo de registro", resultClaimCta: "Cómo reclamarlo", preparing: "Estamos preparando los resultados" },
  id: { ended: "Pendaftaran undian sudah ditutup", announce: "Pengumuman", check: "Lihat hasilku", mine: "Pendaftaranku", chances: "Peluang menang", times: "{n}", entered: "Sudah ikut", pickBias: "Pilih bias-mu", luckyEnter: "Ikut Lucky Draw", closedShort: "Pendaftaran ditutup", bannerWait: "Pengumuman {date}", myAnnounce: "Pengumuman {date}", resultTitle: "Hasil undian", resultWon: "Kamu menang US${usd}", resultLost: "Kali ini belum menang", resultClaim: "Kami kirim cara klaimnya ke email pendaftaranmu", resultClaimCta: "Cara klaim", preparing: "Hasil sedang disiapkan" },
  vi: { ended: "Đã đóng đăng ký bốc thăm", announce: "Công bố kết quả", check: "Xem kết quả", mine: "Lượt tham gia của bạn", chances: "Cơ hội trúng", times: "{n}", entered: "Đã tham gia", pickBias: "Chọn thần tượng của bạn", luckyEnter: "Tham gia Lucky Draw", closedShort: "Đã đóng đăng ký", bannerWait: "Công bố {date}", myAnnounce: "Công bố {date}", resultTitle: "Kết quả bốc thăm", resultWon: "Bạn trúng US${usd}", resultLost: "Lần này bạn chưa trúng", resultClaim: "Chúng tôi sẽ gửi hướng dẫn nhận thưởng đến email đăng ký", resultClaimCta: "Cách nhận thưởng", preparing: "Kết quả đang được chuẩn bị" },
  th: { ended: "ปิดรับสมัครแล้ว", announce: "ประกาศผล", check: "ดูผลของฉัน", mine: "การเข้าร่วมของฉัน", chances: "โอกาสถูกรางวัล", times: "{n}", entered: "เข้าร่วมแล้ว", pickBias: "เลือกศิลปินที่ชอบ", luckyEnter: "ร่วม Lucky Draw", closedShort: "ปิดรับสมัคร", bannerWait: "ประกาศผล {date}", myAnnounce: "ประกาศผล {date}", resultTitle: "ผลการสุ่มรางวัล", resultWon: "คุณถูกรางวัล US${usd}", resultLost: "ครั้งนี้ยังไม่ถูกรางวัล", resultClaim: "เราจะส่งวิธีรับรางวัลไปที่อีเมลที่ใช้สมัคร", resultClaimCta: "วิธีรับรางวัล", preparing: "กำลังเตรียมผลรางวัล" },
  pt: { ended: "O sorteio foi encerrado", announce: "Resultados", check: "Ver meu resultado", mine: "Sua participação", chances: "Chances", times: "{n}", entered: "Participando", pickBias: "Escolha seu favorito", luckyEnter: "Participar do Lucky Draw", closedShort: "Inscrições encerradas", bannerWait: "Resultados em {date}", myAnnounce: "Resultados {date}", resultTitle: "Resultado do sorteio", resultWon: "Você ganhou US${usd}", resultLost: "Dessa vez você não ganhou", resultClaim: "Enviaremos como receber para o seu e-mail de cadastro", resultClaimCta: "Como receber", preparing: "Os resultados estão sendo preparados" },
  fr: { ended: "Le tirage est terminé", announce: "Résultats", check: "Voir mon résultat", mine: "Votre participation", chances: "Chances", times: "{n}", entered: "Inscrit", pickBias: "Choisissez votre favori", luckyEnter: "Participer au Lucky Draw", closedShort: "Inscriptions closes", bannerWait: "Résultats le {date}", myAnnounce: "Résultats {date}", resultTitle: "Résultat du tirage", resultWon: "Vous avez gagné US${usd}", resultLost: "Pas gagné cette fois", resultClaim: "Nous enverrons la marche à suivre à votre e-mail d’inscription", resultClaimCta: "Comment la recevoir", preparing: "Les résultats sont en cours de préparation" },
  ru: { ended: "Приём заявок завершён", announce: "Итоги", check: "Узнать результат", mine: "Ваше участие", chances: "Шансы", times: "{n}", entered: "Вы участвуете", pickBias: "Выберите любимого артиста", luckyEnter: "Участвовать в Lucky Draw", closedShort: "Приём завершён", bannerWait: "Итоги {date}", myAnnounce: "Итоги {date}", resultTitle: "Результат розыгрыша", resultWon: "Вы выиграли US${usd}", resultLost: "В этот раз не повезло", resultClaim: "Мы отправим инструкцию по получению на e-mail, указанный при регистрации", resultClaimCta: "Как получить", preparing: "Результаты готовятся" },
  mn: { ended: "Бүртгэл хаагдсан", announce: "Үр дүн", check: "Үр дүнгээ харах", mine: "Миний оролцоо", chances: "Хожих боломж", times: "{n}", entered: "Оролцсон", pickBias: "Дуртай уран бүтээлчээ сонгох", luckyEnter: "Lucky Draw-д оролцох", closedShort: "Бүртгэл хаагдсан", bannerWait: "Үр дүн {date}", myAnnounce: "Үр дүн {date}", resultTitle: "Сугалааны үр дүн", resultWon: "Та US${usd} хожлоо", resultLost: "Энэ удаад хожоогүй", resultClaim: "Авах зааврыг бүртгүүлсэн имэйл рүү тань илгээнэ", resultClaimCta: "Хэрхэн авах", preparing: "Үр дүнг бэлтгэж байна" },
} satisfies Record<AppLocale, Copy>;

export function raffleAftercareText(locale: AppLocale, key: RaffleAftercareKey, values: Record<string, string | number> = {}): string {
  return Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), raffleAftercare[locale][key]);
}

/** 이벤트 시간대(한국)의 날짜·시각을 그 언어로. 발표 시각은 한국 시간 그대로 두고 `KST`를 붙인다. */
export function raffleAnnounceDate(locale: AppLocale, time: number): string {
  // 몽골어의 월 이름은 서수 낱말로 길게 나와 버튼 글에 넣기엔 길다. 숫자로 쓴다(12-р сарын 18).
  if (locale === "mn") {
    const part = (type: "month" | "day") => new Intl.DateTimeFormat("en", { timeZone: "Asia/Seoul", [type]: "numeric" }).format(time);
    return `${part("month")}-р сарын ${part("day")}`;
  }
  return new Intl.DateTimeFormat(locale, { timeZone: "Asia/Seoul", month: "long", day: "numeric" }).format(time);
}
export function raffleAnnounceMoment(locale: AppLocale, time: number): string {
  const clock = new Intl.DateTimeFormat(locale, { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(time);
  return `${raffleAnnounceDate(locale, time)} ${clock} KST`;
}
export function raffleAnnounceShort(locale: AppLocale, time: number): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" }).format(time);
}
