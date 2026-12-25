import { luckyMileageCost } from "@/features/benefit/lucky-mileage";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { formatMileage } from "@/i18n/format-mileage";
import type { AppLocale } from "@/i18n/locales";

/** 럭키드로우 칸 아래 안내(대표 11/30 19:25, 196121). 숫자는 `features/benefit/lucky-mileage.ts` 에서 받고, 정해지지 않은 확률은 '공개 예정'이다. */
type GuideLines = Readonly<{
  how: string; entryTitle: string; entry: string; earn: string; limit: string; odds: string;
  candidates: string; product: string; fanGoods: string; notFinal: string;
}>;

const lines: Record<AppLocale, GuideLines> = {
  ko: { how: "응모 방법 (오픈 예정)", entryTitle: "럭키드로우 응모 (오픈 예정)", entry: "1회 {one}(10연속 {ten})로 응모해요.", earn: "마일리지는 출석·글·응원·광고 시청 등으로 모을 수 있어요.", limit: "하루 응모 한도는 최애 등급에 따라 {min}~{max}회예요.", odds: "당첨 확률: 오픈 때 공개", candidates: "출시 후보 상품", product: "상품", fanGoods: "팬굿즈", notFinal: "확정이 아니라서 바뀔 수 있어요." },
  en: { how: "How to enter (planned)", entryTitle: "Lucky draw entry (planned)", entry: "Enter with {one} per draw ({ten} for 10 in a row).", earn: "You can earn miles through check-ins, posts, cheers, watching ads and more.", limit: "Daily limit: {min}–{max} entries, depending on your favorite’s tier.", odds: "Odds: revealed at launch", candidates: "Prize candidates", product: "Items", fanGoods: "Fan goods", notFinal: "Not final. Prizes may change." },
  ja: { how: "応募方法（公開予定）", entryTitle: "ラッキードロー応募（公開予定）", entry: "1回{one}（10回連続は{ten}）で応募します。", earn: "マイルは出席・投稿・応援・広告の視聴などでためられます。", limit: "1日の応募上限は推しの等級により{min}～{max}回です。", odds: "当選確率：オープン時に公開", candidates: "景品の候補", product: "商品", fanGoods: "ファングッズ", notFinal: "確定ではないため、変わることがあります。" },
  "zh-Hans": { how: "参与方式（即将开放）", entryTitle: "幸运抽奖参与（即将开放）", entry: "抽1次用{one}（连抽10次用{ten}）。", earn: "可通过签到、发帖、应援、观看广告等方式积攒里程。", limit: "每日上限为{min}～{max}次，按本命等级而定。", odds: "中奖概率：开放时公布", candidates: "奖品候选", product: "商品", fanGoods: "粉丝周边", notFinal: "尚未确定，可能调整。" },
  "zh-Hant": { how: "參加方式（即將開放）", entryTitle: "幸運抽獎參加（即將開放）", entry: "抽1次用{one}（連抽10次用{ten}）。", earn: "可透過簽到、發文、應援、觀看廣告等方式累積里程。", limit: "每日上限為{min}～{max}次，依本命等級而定。", odds: "中獎機率：開放時公布", candidates: "獎品候選", product: "商品", fanGoods: "粉絲周邊", notFinal: "尚未確定，可能調整。" },
  es: { how: "Cómo participar (previsto)", entryTitle: "Participación en el sorteo (prevista)", entry: "Participas con {one} por sorteo ({ten} por 10 seguidos).", earn: "Puedes ganar millas con la asistencia, tus publicaciones, tus ánimos, viendo anuncios y más.", limit: "Límite diario: de {min} a {max} participaciones según el nivel con tu favorito.", odds: "Probabilidad de ganar: se publicará al abrir", candidates: "Premios candidatos", product: "Productos", fanGoods: "Para fans", notFinal: "No es definitivo y puede cambiar." },
  id: { how: "Cara ikut (rencana)", entryTitle: "Ikut undian (rencana)", entry: "Ikut dengan {one} per undian ({ten} untuk 10 kali beruntun).", earn: "Mil bisa dikumpulkan lewat absensi, postingan, dukungan, menonton iklan, dan lainnya.", limit: "Batas harian {min}–{max} kali, tergantung tingkat bersama bias kamu.", odds: "Peluang menang: diumumkan saat dibuka", candidates: "Calon hadiah", product: "Produk", fanGoods: "Merch fan", notFinal: "Belum final dan bisa berubah." },
  vi: { how: "Cách tham gia (dự kiến)", entryTitle: "Tham gia rút thăm (dự kiến)", entry: "Tham gia với {one} mỗi lượt ({ten} cho 10 lượt liên tiếp).", earn: "Bạn có thể tích dặm bằng điểm danh, đăng bài, cổ vũ, xem quảng cáo và hơn thế.", limit: "Giới hạn mỗi ngày {min}–{max} lượt, tùy hạng với thần tượng của bạn.", odds: "Tỷ lệ trúng: công bố khi mở", candidates: "Phần thưởng dự kiến", product: "Sản phẩm", fanGoods: "Quà cho fan", notFinal: "Chưa chốt và có thể thay đổi." },
  th: { how: "วิธีร่วมลุ้น (ตามแผน)", entryTitle: "ร่วมลุ้นรางวัล (ตามแผน)", entry: "ร่วมลุ้นครั้งละ {one} (ต่อเนื่อง 10 ครั้ง {ten})", earn: "สะสมไมล์ได้จากการเช็กอิน โพสต์ เชียร์ ดูโฆษณา และอื่น ๆ", limit: "จำกัดวันละ {min}–{max} ครั้ง ตามระดับกับเมนของคุณ", odds: "โอกาสถูกรางวัล: ประกาศเมื่อเปิด", candidates: "ของรางวัลที่กำลังพิจารณา", product: "สินค้า", fanGoods: "ของสำหรับแฟน", notFinal: "ยังไม่สรุปและอาจเปลี่ยนแปลงได้" },
  pt: { how: "Como participar (previsto)", entryTitle: "Participação no sorteio (prevista)", entry: "Participe com {one} por sorteio ({ten} em 10 seguidos).", earn: "Você acumula milhas com presença, posts, torcida, anúncios assistidos e mais.", limit: "Limite diário de {min} a {max} participações, conforme seu nível com o favorito.", odds: "Chance de ganhar: divulgada na abertura", candidates: "Prêmios candidatos", product: "Produtos", fanGoods: "Para fãs", notFinal: "Ainda não é definitivo e pode mudar." },
  fr: { how: "Comment participer (prévu)", entryTitle: "Participation au tirage (prévue)", entry: "Participez avec {one} par tirage ({ten} pour 10 d’affilée).", earn: "Gagnez des miles avec la présence, les posts, les encouragements, les publicités regardées et plus.", limit: "Limite quotidienne : {min} à {max} participations selon votre niveau auprès de votre favori.", odds: "Chances de gain : annoncées à l’ouverture", candidates: "Lots envisagés", product: "Produits", fanGoods: "Pour les fans", notFinal: "Non définitif, la liste peut changer." },
  ru: { how: "Как участвовать (планируется)", entryTitle: "Участие в розыгрыше (планируется)", entry: "Участие: {one} за попытку ({ten} за 10 подряд).", earn: "Мили можно копить за отметки, посты, поддержку, просмотр рекламы и не только.", limit: "Дневной лимит: {min}–{max} попыток в зависимости от уровня у любимца.", odds: "Шансы на выигрыш: объявим при запуске", candidates: "Возможные призы", product: "Товары", fanGoods: "Для фанатов", notFinal: "Список не окончательный и может измениться." },
  mn: { how: "Оролцох арга (удахгүй нээгдэнэ)", entryTitle: "Лаки сугалаанд оролцох (удахгүй нээгдэнэ)", entry: "Сугалаа бүрт {one} (10 дараалан {ten})-өөр оролцоно.", earn: "Миль бүртгэл, нийтлэл, дэмжлэг, сурталчилгаа үзэх зэргээр цуглуулна.", limit: "Өдрийн оролцооны хязгаар таны дуртай бүтээгчийн зэрэглэлээс хамаарч {min}–{max} удаа.", odds: "Хожих магадлал: нээгдэхэд зарлана", candidates: "Шагналын нэр дэвшигчид", product: "Бүтээгдэхүүн", fanGoods: "Фэн бараа", notFinal: "Эцсийн биш. Шагнал өөрчлөгдөж болно." },
};

export const luckyGuideLines = (locale: AppLocale) => lines[locale];

/** 응모 방법은 마일리지 응모 하나다(사용자 11/30 23:1x). 굿즈 탭 안내와 덕질미션북(`/follow`)이 같은 두 문장을 쓴다. */
export function luckyEntryText(locale: AppLocale): Readonly<{ title: string; entry: string; earn: string }> {
  const { entryTitle, entry, earn } = lines[locale];
  return { title: entryTitle, entry: entry.replace("{one}", formatMileage(luckyMileageCost(1), locale)).replace("{ten}", formatMileage(luckyMileageCost(10), locale)), earn };
}

/** 이미 갖고 있는 응모권은 장수만 적는다. 오픈 때 어떻게 처리하는지는 이 문장에 적지 않는다(FB-1201-PROD-WAVE3-FIX). */
const heldTickets: Record<AppLocale, string> = {
  ko: "보유 응모권 {n}장", en: "Tickets held: {n}", ja: "保有中の応募券：{n}枚", "zh-Hans": "持有抽奖券：{n}张", "zh-Hant": "持有抽獎券：{n}張",
  es: "Boletos que tienes: {n}", id: "Tiket yang dimiliki: {n}", vi: "Vé đang có: {n}", th: "ตั๋วที่มี: {n} ใบ",
  pt: "Bilhetes que você tem: {n}", fr: "Billets en votre possession : {n}", ru: "Ваши билеты: {n}",
  mn: "Байгаа тасалбар: {n}",
};

export const heldTicketsText = (locale: AppLocale, tickets: number) => heldTickets[locale].replace("{n}", tickets.toLocaleString(locale));

type PrizeNames = readonly [starbucks: string, cap: string, apparel: string, phoneCase: string, photo: string, coffeeChat: string, fanMeeting: string];

/** 상표는 글자로만 적는다(로고·상표 그림 없음). `{elina}`·`{changha}` 는 언어별 크리에이터 표기로 바꾼다. */
const prizes: Record<AppLocale, PrizeNames> = {
  ko: ["스타벅스 쿠폰", "칠사 모자", "뱅크시 의류", "{elina} x 비피오 케이스", "{changha} 비공개 사진", "최애 커피챗 티켓", "최애 팬미팅 티켓"],
  en: ["Starbucks coupon", "CHILLSA cap", "Banksy apparel", "{elina} x beepio case", "Unreleased {changha} photo", "Coffee chat ticket with your favorite", "Your favorite’s fan meeting ticket"],
  ja: ["スターバックスのクーポン", "CHILLSAのキャップ", "バンクシーの衣類", "{elina} x beepioのケース", "{changha}の未公開写真", "推しとのコーヒーチャット券", "推しのファンミーティング券"],
  "zh-Hans": ["星巴克优惠券", "CHILLSA 帽子", "Banksy 服饰", "{elina} x beepio 手机壳", "{changha} 未公开照片", "本命咖啡聊天券", "本命见面会门票"],
  "zh-Hant": ["星巴克優惠券", "CHILLSA 帽子", "Banksy 服飾", "{elina} x beepio 手機殼", "{changha} 未公開照片", "本命咖啡聊天券", "本命見面會門票"],
  es: ["Cupón de Starbucks", "Gorra CHILLSA", "Ropa de Banksy", "Funda {elina} x beepio", "Foto inédita de {changha}", "Pase de charla con café con tu favorito", "Entrada al fan meeting de tu favorito"],
  id: ["Kupon Starbucks", "Topi CHILLSA", "Pakaian Banksy", "Casing {elina} x beepio", "Foto {changha} yang belum dirilis", "Tiket coffee chat bareng bias", "Tiket fan meeting bias"],
  vi: ["Phiếu Starbucks", "Mũ CHILLSA", "Trang phục Banksy", "Ốp {elina} x beepio", "Ảnh chưa công bố của {changha}", "Vé trò chuyện cà phê với thần tượng", "Vé fan meeting của thần tượng"],
  th: ["คูปอง Starbucks", "หมวก CHILLSA", "เสื้อผ้า Banksy", "เคส {elina} x beepio", "รูปที่ยังไม่เผยแพร่ของ {changha}", "ตั๋วคุยกาแฟกับเมน", "บัตรแฟนมีตของเมน"],
  pt: ["Cupom Starbucks", "Boné CHILLSA", "Roupas Banksy", "Capa {elina} x beepio", "Foto inédita de {changha}", "Ingresso para um café com seu favorito", "Ingresso para o fan meeting do favorito"],
  fr: ["Coupon Starbucks", "Casquette CHILLSA", "Vêtements Banksy", "Coque {elina} x beepio", "Photo inédite de {changha}", "Billet café-rencontre avec votre favori", "Billet pour le fan meeting de votre favori"],
  ru: ["Купон Starbucks", "Кепка CHILLSA", "Одежда Banksy", "Чехол {elina} x beepio", "Неопубликованное фото {changha}", "Билет на кофе-встречу с любимцем", "Билет на фан-встречу любимца"],
  mn: ["Starbucks купон", "CHILLSA малгай", "Banksy хувцас", "{elina} x beepio гэр", "Хараахан гараагүй {changha} зураг", "Дуртай бүтээгчтэйгээ кофе чатлах тасалбар", "Дуртай бүтээгчийн фэнмийтингийн тасалбар"],
};

/** 표의 두 열: 상품 3개와 팬굿즈 4개. */
export function luckyGuidePrizes(locale: AppLocale): Readonly<{ products: readonly string[]; fanGoods: readonly string[] }> {
  const [starbucks, cap, apparel, ...fan] = prizes[locale];
  return {
    products: [starbucks, cap, apparel],
    fanGoods: fan.map(name => name.replace("{elina}", creatorName("elina", locale)).replace("{changha}", creatorName("changha", locale))),
  };
}
