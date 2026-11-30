import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";

/** 럭키드로우 칸 아래 안내(대표 11/30 19:25, 196121). 숫자는 `features/benefit/lucky-mileage.ts` 에서 받고, 정해지지 않은 확률은 '공개 예정'이다. */
type GuideLines = Readonly<{
  how: string; exchange: string; cost: string; limit: string; odds: string;
  candidates: string; product: string; fanGoods: string; notFinal: string;
}>;

const lines: Record<AppLocale, GuideLines> = {
  ko: { how: "응모 방법 (오픈 예정)", exchange: "응모하려면 마일리지를 응모권으로 바꿔요. 바꿀 때는 광고를 봐야 해요.", cost: "응모 1회 {one}, 10회 연속 {ten}", limit: "하루 응모 한도는 최애 등급에 따라 {min}~{max}회예요.", odds: "당첨 확률: 공개 예정", candidates: "출시 후보 상품", product: "상품", fanGoods: "팬굿즈", notFinal: "확정이 아니라서 바뀔 수 있어요." },
  en: { how: "How to enter (planned)", exchange: "To enter, exchange miles for a draw ticket. You need to watch an ad to exchange.", cost: "1 entry: {one} · 10 in a row: {ten}", limit: "Daily limit: {min}–{max} entries, depending on your favorite’s tier.", odds: "Odds: to be announced", candidates: "Prize candidates", product: "Items", fanGoods: "Fan goods", notFinal: "Not final. Prizes may change." },
  ja: { how: "応募方法（公開予定）", exchange: "応募するにはマイルを応募券に交換します。交換するときは広告の視聴が必要です。", cost: "応募1回 {one}、10回連続 {ten}", limit: "1日の応募上限は推しの等級により{min}～{max}回です。", odds: "当選確率：公開予定", candidates: "景品の候補", product: "商品", fanGoods: "ファングッズ", notFinal: "確定ではないため、変わることがあります。" },
  "zh-Hans": { how: "参与方式（即将开放）", exchange: "参与抽奖需先用里程兑换抽奖券。兑换时需要观看广告。", cost: "抽1次 {one}，连抽10次 {ten}", limit: "每日上限为{min}～{max}次，按本命等级而定。", odds: "中奖概率：待公布", candidates: "奖品候选", product: "商品", fanGoods: "粉丝周边", notFinal: "尚未确定，可能调整。" },
  "zh-Hant": { how: "參加方式（即將開放）", exchange: "參加抽獎需先用里程兌換抽獎券。兌換時需要觀看廣告。", cost: "抽1次 {one}，連抽10次 {ten}", limit: "每日上限為{min}～{max}次，依本命等級而定。", odds: "中獎機率：待公布", candidates: "獎品候選", product: "商品", fanGoods: "粉絲周邊", notFinal: "尚未確定，可能調整。" },
  es: { how: "Cómo participar (previsto)", exchange: "Para participar, canjea millas por un boleto. Para canjear tienes que ver un anuncio.", cost: "1 participación: {one} · 10 seguidas: {ten}", limit: "Límite diario: de {min} a {max} participaciones según el nivel con tu favorito.", odds: "Probabilidad de ganar: se publicará", candidates: "Premios candidatos", product: "Productos", fanGoods: "Para fans", notFinal: "No es definitivo y puede cambiar." },
  id: { how: "Cara ikut (rencana)", exchange: "Untuk ikut, tukarkan mil dengan tiket undian. Kamu perlu menonton iklan saat menukar.", cost: "1 kali: {one} · 10 kali beruntun: {ten}", limit: "Batas harian {min}–{max} kali, tergantung tingkat bersama bias kamu.", odds: "Peluang menang: akan diumumkan", candidates: "Calon hadiah", product: "Produk", fanGoods: "Merch fan", notFinal: "Belum final dan bisa berubah." },
  vi: { how: "Cách tham gia (dự kiến)", exchange: "Để tham gia, hãy đổi dặm lấy vé rút thăm. Bạn cần xem quảng cáo khi đổi.", cost: "1 lượt: {one} · 10 lượt liên tiếp: {ten}", limit: "Giới hạn mỗi ngày {min}–{max} lượt, tùy hạng với thần tượng của bạn.", odds: "Tỷ lệ trúng: sẽ công bố", candidates: "Phần thưởng dự kiến", product: "Sản phẩm", fanGoods: "Quà cho fan", notFinal: "Chưa chốt và có thể thay đổi." },
  th: { how: "วิธีร่วมลุ้น (ตามแผน)", exchange: "การร่วมลุ้นต้องแลกไมล์เป็นตั๋วจับรางวัล และต้องดูโฆษณาตอนแลก", cost: "1 ครั้ง {one} · ต่อเนื่อง 10 ครั้ง {ten}", limit: "จำกัดวันละ {min}–{max} ครั้ง ตามระดับกับเมนของคุณ", odds: "โอกาสถูกรางวัล: จะประกาศภายหลัง", candidates: "ของรางวัลที่กำลังพิจารณา", product: "สินค้า", fanGoods: "ของสำหรับแฟน", notFinal: "ยังไม่สรุปและอาจเปลี่ยนแปลงได้" },
  pt: { how: "Como participar (previsto)", exchange: "Para participar, troque milhas por um bilhete de sorteio. Você precisa assistir a um anúncio para trocar.", cost: "1 participação: {one} · 10 seguidas: {ten}", limit: "Limite diário de {min} a {max} participações, conforme seu nível com o favorito.", odds: "Chance de ganhar: a divulgar", candidates: "Prêmios candidatos", product: "Produtos", fanGoods: "Para fãs", notFinal: "Ainda não é definitivo e pode mudar." },
  fr: { how: "Comment participer (prévu)", exchange: "Pour participer, échangez des miles contre un ticket de tirage. Il faut regarder une publicité pour l’échange.", cost: "1 participation : {one} · 10 d’affilée : {ten}", limit: "Limite quotidienne : {min} à {max} participations selon votre niveau auprès de votre favori.", odds: "Chances de gain : à venir", candidates: "Lots envisagés", product: "Produits", fanGoods: "Pour les fans", notFinal: "Non définitif, la liste peut changer." },
  ru: { how: "Как участвовать (планируется)", exchange: "Чтобы участвовать, обменяйте мили на билет розыгрыша. Для обмена нужно посмотреть рекламу.", cost: "1 попытка: {one} · 10 подряд: {ten}", limit: "Дневной лимит: {min}–{max} попыток в зависимости от уровня у любимца.", odds: "Шансы на выигрыш: объявим позже", candidates: "Возможные призы", product: "Товары", fanGoods: "Для фанатов", notFinal: "Список не окончательный и может измениться." },
  get mn() { return this.en; },
};

export const luckyGuideLines = (locale: AppLocale) => lines[locale];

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
  get mn() { return this.en; },
};

/** 표의 두 열: 상품 3개와 팬굿즈 4개. */
export function luckyGuidePrizes(locale: AppLocale): Readonly<{ products: readonly string[]; fanGoods: readonly string[] }> {
  const [starbucks, cap, apparel, ...fan] = prizes[locale];
  return {
    products: [starbucks, cap, apparel],
    fanGoods: fan.map(name => name.replace("{elina}", creatorName("elina", locale)).replace("{changha}", creatorName("changha", locale))),
  };
}
