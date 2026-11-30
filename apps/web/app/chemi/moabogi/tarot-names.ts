/**
 * 몰아보기 카드의 타로 이름. 타로 풀이 글은 한국어·몽골어·영어만 있어(그 밖은 영어 글, 운영 오픈 점검표 Q4-A)
 * 저장 카드에는 나머지 10개 언어의 널리 쓰는 라이더-웨이트 카드 이름을 여기서 조합한다.
 * 키워드 156개는 아직 번역이 없어, 그 언어에서는 뽑은 카드의 계열(메이저·완드·컵·소드·펜타클) 한 줄을 쓴다.
 */
type Names = {
  /** 메이저 아르카나 0~21 */
  major: readonly string[];
  /** 에이스, 2~10, 시종, 기사, 여왕, 왕 */
  rank: readonly string[];
  /** 완드, 컵, 소드, 펜타클 */
  suit: readonly [string, string, string, string];
  minor: (rank: string, suit: string) => string;
  /** 메이저, 완드, 컵, 소드, 펜타클 계열 한 줄 */
  theme: readonly [string, string, string, string, string];
};

const words = (value: string) => value.split("|");

const tables: Record<string, Names> = {
  ja: {
    major: words("愚者|魔術師|女教皇|女帝|皇帝|教皇|恋人|戦車|力|隠者|運命の輪|正義|吊るされた男|死神|節制|悪魔|塔|星|月|太陽|審判|世界"),
    rank: words("エース|2|3|4|5|6|7|8|9|10|ペイジ|ナイト|クイーン|キング"),
    suit: ["ワンド", "カップ", "ソード", "ペンタクル"],
    minor: (rank, suit) => `${suit}の${rank}`,
    theme: ["大きな流れのカード", "行動と情熱のカード", "気持ちと関係のカード", "考えと決断のカード", "暮らしとお金のカード"],
  },
  "zh-Hans": {
    major: words("愚者|魔术师|女祭司|皇后|皇帝|教皇|恋人|战车|力量|隐者|命运之轮|正义|倒吊人|死神|节制|恶魔|高塔|星星|月亮|太阳|审判|世界"),
    rank: words("王牌|二|三|四|五|六|七|八|九|十|侍从|骑士|王后|国王"),
    suit: ["权杖", "圣杯", "宝剑", "星币"],
    minor: (rank, suit) => `${suit}${rank}`,
    theme: ["大方向的牌", "行动与热情的牌", "心情与关系的牌", "思考与决定的牌", "生活与金钱的牌"],
  },
  "zh-Hant": {
    major: words("愚者|魔術師|女祭司|皇后|皇帝|教皇|戀人|戰車|力量|隱者|命運之輪|正義|倒吊人|死神|節制|惡魔|高塔|星星|月亮|太陽|審判|世界"),
    rank: words("王牌|二|三|四|五|六|七|八|九|十|侍從|騎士|王后|國王"),
    suit: ["權杖", "聖杯", "寶劍", "錢幣"],
    minor: (rank, suit) => `${suit}${rank}`,
    theme: ["大方向的牌", "行動與熱情的牌", "心情與關係的牌", "思考與決定的牌", "生活與金錢的牌"],
  },
  es: {
    major: words("El Loco|El Mago|La Sacerdotisa|La Emperatriz|El Emperador|El Sumo Sacerdote|Los Enamorados|El Carro|La Fuerza|El Ermitaño|La Rueda de la Fortuna|La Justicia|El Colgado|La Muerte|La Templanza|El Diablo|La Torre|La Estrella|La Luna|El Sol|El Juicio|El Mundo"),
    rank: words("As|Dos|Tres|Cuatro|Cinco|Seis|Siete|Ocho|Nueve|Diez|Sota|Caballero|Reina|Rey"),
    suit: ["Bastos", "Copas", "Espadas", "Oros"],
    minor: (rank, suit) => `${rank} de ${suit}`,
    theme: ["Carta de grandes cambios", "Carta de acción y pasión", "Carta de emociones y vínculos", "Carta de ideas y decisiones", "Carta de lo práctico y el dinero"],
  },
  fr: {
    major: words("Le Mat|Le Bateleur|La Papesse|L’Impératrice|L’Empereur|Le Pape|L’Amoureux|Le Chariot|La Force|L’Hermite|La Roue de Fortune|La Justice|Le Pendu|La Mort|Tempérance|Le Diable|La Tour|L’Étoile|La Lune|Le Soleil|Le Jugement|Le Monde"),
    rank: words("As|Deux|Trois|Quatre|Cinq|Six|Sept|Huit|Neuf|Dix|Valet|Cavalier|Reine|Roi"),
    suit: ["Bâtons", "Coupes", "Épées", "Deniers"],
    minor: (rank, suit) => `${rank} ${suit === "Épées" ? "d’" : "de "}${suit}`,
    theme: ["Carte des grands tournants", "Carte d’action et de passion", "Carte du cœur et des liens", "Carte des idées et des choix", "Carte du concret et de l’argent"],
  },
  id: {
    major: words("Si Bodoh|Pesulap|Pendeta Wanita|Permaisuri|Kaisar|Pendeta Agung|Sepasang Kekasih|Kereta Perang|Kekuatan|Pertapa|Roda Keberuntungan|Keadilan|Orang Tergantung|Kematian|Keseimbangan|Iblis|Menara|Bintang|Bulan|Matahari|Penghakiman|Dunia"),
    rank: words("As|Dua|Tiga|Empat|Lima|Enam|Tujuh|Delapan|Sembilan|Sepuluh|Pelayan|Kesatria|Ratu|Raja"),
    suit: ["Tongkat", "Cawan", "Pedang", "Koin"],
    minor: (rank, suit) => `${rank} ${suit}`,
    theme: ["Kartu perubahan besar", "Kartu aksi dan semangat", "Kartu perasaan dan relasi", "Kartu pikiran dan keputusan", "Kartu keseharian dan uang"],
  },
  pt: {
    major: words("O Louco|O Mago|A Sacerdotisa|A Imperatriz|O Imperador|O Hierofante|Os Enamorados|O Carro|A Força|O Eremita|A Roda da Fortuna|A Justiça|O Enforcado|A Morte|A Temperança|O Diabo|A Torre|A Estrela|A Lua|O Sol|O Julgamento|O Mundo"),
    rank: words("Ás|Dois|Três|Quatro|Cinco|Seis|Sete|Oito|Nove|Dez|Valete|Cavaleiro|Rainha|Rei"),
    suit: ["Paus", "Copas", "Espadas", "Ouros"],
    minor: (rank, suit) => `${rank} de ${suit}`,
    theme: ["Carta das grandes viradas", "Carta de ação e paixão", "Carta de sentimentos e laços", "Carta de ideias e decisões", "Carta do dia a dia e do dinheiro"],
  },
  ru: {
    major: words("Шут|Маг|Верховная Жрица|Императрица|Император|Иерофант|Влюблённые|Колесница|Сила|Отшельник|Колесо Фортуны|Справедливость|Повешенный|Смерть|Умеренность|Дьявол|Башня|Звезда|Луна|Солнце|Суд|Мир"),
    rank: words("Туз|Двойка|Тройка|Четвёрка|Пятёрка|Шестёрка|Семёрка|Восьмёрка|Девятка|Десятка|Паж|Рыцарь|Королева|Король"),
    suit: ["жезлов", "кубков", "мечей", "пентаклей"],
    minor: (rank, suit) => `${rank} ${suit}`,
    theme: ["Карта больших перемен", "Карта действия и азарта", "Карта чувств и отношений", "Карта мыслей и решений", "Карта быта и денег"],
  },
  th: {
    major: words("คนเขลา|นักมายากล|นักบวชหญิง|จักรพรรดินี|จักรพรรดิ|พระสังฆราช|คู่รัก|รถศึก|พลัง|ฤๅษี|กงล้อแห่งโชคชะตา|ความยุติธรรม|คนแขวน|ความตาย|ความพอดี|ปีศาจ|หอคอย|ดวงดาว|ดวงจันทร์|ดวงอาทิตย์|การพิพากษา|โลก"),
    rank: words("เอซ|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|เด็กรับใช้|อัศวิน|ราชินี|ราชา"),
    suit: ["ไม้เท้า", "ถ้วย", "ดาบ", "เหรียญ"],
    minor: (rank, suit) => `${rank} ${suit}`,
    theme: ["ไพ่แห่งจุดเปลี่ยน", "ไพ่แห่งการลงมือและไฟในใจ", "ไพ่แห่งความรู้สึกและผู้คน", "ไพ่แห่งความคิดและการตัดสินใจ", "ไพ่แห่งชีวิตจริงและการเงิน"],
  },
  vi: {
    major: words("Chàng Khờ|Ảo Thuật Gia|Nữ Tư Tế|Hoàng Hậu|Hoàng Đế|Giáo Hoàng|Đôi Tình Nhân|Cỗ Xe|Sức Mạnh|Ẩn Sĩ|Vòng Quay Số Phận|Công Lý|Người Treo Ngược|Cái Chết|Tiết Chế|Ác Quỷ|Tòa Tháp|Ngôi Sao|Mặt Trăng|Mặt Trời|Phán Xét|Thế Giới"),
    rank: words("Át|Hai|Ba|Bốn|Năm|Sáu|Bảy|Tám|Chín|Mười|Tiểu Đồng|Hiệp Sĩ|Nữ Hoàng|Nhà Vua"),
    suit: ["Gậy", "Cốc", "Kiếm", "Tiền"],
    minor: (rank, suit) => `${rank} ${suit}`,
    theme: ["Lá bài của bước ngoặt", "Lá bài của hành động và đam mê", "Lá bài của cảm xúc và gắn kết", "Lá bài của suy nghĩ và quyết định", "Lá bài của đời sống và tiền bạc"],
  },
};

/** 이 언어의 풀이 글이 따로 없으면 카드 이름과 계열 한 줄을, 있으면(한국어·몽골어·영어) null 을 돌려준다. 번호는 덱 순서(0~77). */
export function localizedTarot(card: number, locale: string) {
  const table = tables[locale];
  if (!table) return null;
  if (card < 22) return { name: table.major[card]!, keyword: table.theme[0] };
  const suit = Math.floor((card - 22) / 14);
  return { name: table.minor(table.rank[(card - 22) % 14]!, table.suit[suit]!), keyword: table.theme[suit + 1]! };
}

export const localizedTarotLocales = Object.keys(tables);
