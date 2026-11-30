import { frameArt, type CardTier, type FortuneCardModel } from "./card-model";

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;
const LEFT = 118;
const RIGHT = CARD_WIDTH - LEFT;
const INNER = RIGHT - LEFT;
/** 화면(globals.css body)과 같은 글꼴 목록. 캔버스도 화면과 같은 글꼴로 대체된다. */
const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
const IVORY = "#fffaf2";
const MUTED = "rgba(255,250,242,0.74)";

/** 카드 안에서만 쓰는 등급색(DESIGN.md 케미 몰아보기 카드). metal 은 테두리·막대의 금속 광택, ink 는 이름표 글자색. */
const tiers: Record<CardTier, { metal: readonly string[]; ink: string; glow: string; sparkles: number; rays: boolean }> = {
  bronze: { metal: ["#f6cdaa", "#c9824f", "#8d5330", "#e9ad80"], ink: "#f2bd93", glow: "rgba(222,140,84,0.45)", sparkles: 0, rays: false },
  silver: { metal: ["#ffffff", "#bccadb", "#8392a8", "#eef4fb"], ink: "#dce8f5", glow: "rgba(190,214,245,0.55)", sparkles: 7, rays: false },
  gold: { metal: ["#fff6cf", "#f4c85a", "#b97f1c", "#ffe79a"], ink: "#ffdc83", glow: "rgba(255,200,80,0.65)", sparkles: 14, rays: true },
  legend: { metal: ["#ffa9cc", "#ffe28c", "#a6f0cd", "#9ad2ff", "#ffa9cc"], ink: "#ffd3e6", glow: "rgba(255,160,205,0.75)", sparkles: 26, rays: true },
};

/** 반짝임 자리. 글자를 가리지 않게 카드 양옆 여백(x≤72 · x≥1008), 그림 카드 틈, 로고 양옆에만 둔다. 등급이 높을수록 앞에서부터 더 많이 쓴다. [x, y, 크기] */
const sparkleSpots: readonly (readonly [number, number, number])[] = [
  [70, 640, 17], [1010, 612, 22], [1008, 1052, 15], [1010, 240, 13], [70, 1186, 13], [300, 1796, 14], [782, 1784, 18],
  [66, 430, 12], [1014, 430, 13], [70, 262, 10], [72, 1500, 16], [1008, 1520, 12], [380, 628, 11], [700, 622, 12],
  [66, 900, 10], [1014, 870, 12], [206, 1830, 10], [880, 1832, 11], [1010, 1714, 10], [70, 1734, 10], [640, 1840, 9],
  [380, 1030, 10], [700, 1028, 11], [1012, 1330, 9], [68, 1350, 9], [420, 1782, 9],
];

async function loadImage(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

const font = (weight: 400 | 700 | 800, size: number) => `${weight} ${size}px ${FONT}`;

/** 낱말 단위로 줄을 나눈다. 띄어쓰기가 없는 언어(태국어·일본어·중국어)도 낱말 경계를 쓴다. */
export function wrapLines(text: string, maxWidth: number, measure: (value: string) => number, locale: string) {
  const words = typeof Intl.Segmenter === "function"
    ? [...new Intl.Segmenter(locale, { granularity: "word" }).segment(text)].map(part => part.segment)
    : text.split(/(\s+)/);
  // 한국어는 띄어쓰기 어절째로 옮긴다. 구두점은 앞 낱말에 붙여 줄 머리에 홀로 오지 않게 한다.
  const units: string[] = [];
  for (const word of words) {
    const last = units.length - 1;
    // 9:00–11:00 같은 시각·숫자 범위는 줄 사이에서 끊지 않는다.
    const clock = last >= 0 && /\d[:：–~.-]?$/.test(units[last]!) && /^[\d:：–~-]/.test(word);
    // 프랑스어의 닫는 따옴표는 앞의 띄어쓰기에서 줄을 나누지 않는다.
    if (last >= 0 && word === "»") units[last] += word;
    else if (last >= 0 && !/\s$/.test(units[last]!) && (clock || locale.startsWith("ko") || /^[\s.,!?;:%)\]}·…。、！？」』）]+$/u.test(word))) units[last] += word;
    else units.push(word);
  }
  const lines: string[] = [];
  let line = "";
  for (const unit of units) {
    if (line && measure((line + unit).trimEnd()) > maxWidth) {
      lines.push(line.trim());
      line = "";
    }
    if (!line && measure(unit.trimEnd()) > maxWidth) {
      for (const char of unit) {
        if (line && measure(line + char) > maxWidth) {
          lines.push(line.trim());
          line = "";
        }
        line += char;
      }
    } else line += unit;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

type TextBox = { size: number; min: number; weight: 400 | 700 | 800; width: number; lines: number; leading?: number; color: string; align?: CanvasTextAlign };

/** 칸에 들어갈 때까지 글자를 줄이고, 가장 작은 크기에서도 넘치면 마지막 줄을 …로 끝낸다. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, box: Omit<TextBox, "color" | "align">, locale: string) {
  let size = box.size;
  for (;;) {
    ctx.font = font(box.weight, size);
    const lines = wrapLines(text, box.width, value => ctx.measureText(value).width, locale);
    // 라틴·키릴 낱말은 중간에서 끊기 전에 글자를 먼저 줄인다.
    const whole = (text.match(/[\p{Script=Latin}\p{Script=Cyrillic}’'-]+/gu) ?? []).every(word => ctx.measureText(word).width <= box.width);
    if (lines.length <= box.lines && (whole || size <= box.min)) return { size, lines };
    if (size <= box.min) {
      const kept = lines.slice(0, box.lines);
      let last = kept[box.lines - 1]!;
      while (last && ctx.measureText(`${last}…`).width > box.width) last = last.slice(0, -1);
      kept[box.lines - 1] = `${last.trimEnd()}…`;
      return { size, lines: kept };
    }
    size -= 2;
  }
}

/** y 는 글 묶음의 세로 가운데다. 줄 수가 달라져도 칸 안에서 가운데에 놓인다. */
function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, box: TextBox, locale: string) {
  const { size, lines } = fitText(ctx, text, box, locale);
  const leading = Math.round(size * (box.leading ?? 1.34));
  ctx.font = font(box.weight, size);
  ctx.fillStyle = box.color;
  ctx.textAlign = box.align ?? "left";
  ctx.textBaseline = "middle";
  const first = y - ((lines.length - 1) * leading) / 2;
  lines.forEach((line, index) => ctx.fillText(line, x, first + index * leading, box.width));
  return { size, lines };
}

function metal(ctx: CanvasRenderingContext2D, tier: CardTier, x: number, y: number, width: number, height: number) {
  const colors = tiers[tier].metal;
  const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
  return gradient;
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

/** 네 갈래 빛. */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = size;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  for (const [cx, cy, px, py] of [[0, 0, size, 0], [0, 0, 0, size], [0, 0, -size, 0], [0, 0, 0, -size]] as const) ctx.quadraticCurveTo(cx, cy, px, py);
  ctx.fill();
  ctx.restore();
}

/** 총점 뒤에서 퍼지는 빛살(골드·레전드). */
function rays(ctx: CanvasRenderingContext2D, tier: CardTier, x: number, y: number) {
  const colors = tiers[tier].metal;
  ctx.save();
  ctx.translate(x, y);
  for (let index = 0; index < 24; index++) {
    ctx.rotate(Math.PI / 12);
    const gradient = ctx.createLinearGradient(0, 0, 300, 0);
    gradient.addColorStop(0, tier === "legend" ? colors[index % (colors.length - 1)]! : colors[1]!);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = index % 2 ? 0.1 : 0.2;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(300, -17);
    ctx.lineTo(300, 17);
    ctx.fill();
  }
  ctx.restore();
}

/** 그림 카드 위를 비스듬히 지나는 빛. 레전드는 홀로그램 색, 실버·골드는 흰 빛이다. */
function sheen(ctx: CanvasRenderingContext2D, tier: CardTier, x: number, y: number, width: number, height: number) {
  if (tier === "bronze") return;
  const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
  const stops: [number, string][] = tier === "legend"
    ? [[0.18, "rgba(255,120,190,0)"], [0.32, "rgba(255,120,190,0.34)"], [0.42, "rgba(255,224,120,0.3)"], [0.52, "rgba(140,240,200,0.3)"], [0.62, "rgba(130,200,255,0.34)"], [0.76, "rgba(130,200,255,0)"]]
    : [[0.3, "rgba(255,255,255,0)"], [0.45, `rgba(255,255,255,${tier === "gold" ? 0.28 : 0.22})`], [0.5, "rgba(255,255,255,0.06)"], [0.6, "rgba(255,255,255,0)"]];
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  for (let point = 0; point < 10; point++) {
    const angle = (Math.PI / 5) * point - Math.PI / 2;
    const reach = point % 2 ? radius * 0.46 : radius;
    ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  ctx.closePath();
  ctx.fill();
}

/** 그림을 칸에 꽉 채워 그린다. 뒤집힌 타로는 180도 돌린다. */
function cover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number, rotate: boolean) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sw = width / scale;
  const sh = height / scale;
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  if (rotate) ctx.rotate(Math.PI);
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, -width / 2, -height / 2, width, height);
  ctx.restore();
}

/**
 * 몰아보기 카드 1080×1920. 화면에 보이는 그림과 저장하는 파일이 이 한 번의 그리기에서 나온다.
 * 위에서부터 머리(오늘의 운세 · 이름 · 날짜) → 총점·등급 → 최애 한마디 → 사주·별자리·타로 그림 카드 → 결과 표 → 분야 점수 → 행운 → kyaa.
 */
export async function renderFortuneCard(card: FortuneCardModel, locale: string) {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const [frame, avatar, logo, ...picks] = await Promise.all([
    loadImage(frameArt(card.tier)), loadImage(card.avatar), loadImage("/images/guest-home/kyaa-wordmark.svg"),
    ...card.picks.map(pick => loadImage(pick.art)),
  ]);
  const look = tiers[card.tier];
  const text = (value: string, x: number, y: number, box: TextBox) => write(ctx, value, x, y, box, locale);

  ctx.drawImage(frame!, 0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 머리: 왼쪽 '오늘의 운세', 오른쪽 위 이름과 날짜.
  // 긴 언어의 제목은 두 줄로 나누되 작게 써서 위 테두리에 닿지 않게 한다.
  ctx.font = font(800, 48);
  const oneLine = ctx.measureText(card.title).width <= 480;
  text(card.title, LEFT, 176, { size: oneLine ? 64 : 46, min: oneLine ? 48 : 34, weight: 800, width: oneLine ? 484 : 500, lines: oneLine ? 1 : 2, leading: 1.14, color: IVORY });
  if (card.owner) {
    text(card.owner, RIGHT - 16, 162, { size: 42, min: 30, weight: 700, width: 316, lines: 1, color: IVORY, align: "right" });
    text(card.date, RIGHT - 16, 211, { size: 33, min: 26, weight: 400, width: 316, lines: 1, color: MUTED, align: "right" });
  } else text(card.date, RIGHT - 16, 176, { size: 34, min: 26, weight: 400, width: 316, lines: 1, color: MUTED, align: "right" });
  ctx.fillStyle = metal(ctx, card.tier, LEFT, 244, INNER, 3);
  ctx.fillRect(LEFT, 244, INNER, 3);

  // 총점 · 등급 이름 · 점술 일치 수.
  ctx.font = font(800, 172);
  const scoreWidth = ctx.measureText(card.score).width;
  if (look.rays) rays(ctx, card.tier, LEFT + scoreWidth / 2, 354);
  ctx.save();
  ctx.shadowColor = look.glow;
  ctx.shadowBlur = 38;
  ctx.fillStyle = metal(ctx, card.tier, LEFT, 268, scoreWidth, 172);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(card.score, LEFT, 360);
  ctx.restore();
  const beside = LEFT + scoreWidth + 40;
  ctx.font = font(800, 32);
  const pill = Math.min(RIGHT - beside, ctx.measureText(card.tierName).width + 108);
  ctx.save();
  ctx.shadowColor = look.glow;
  ctx.shadowBlur = 24;
  ctx.fillStyle = metal(ctx, card.tier, beside, 272, pill, 54);
  round(ctx, beside, 272, pill, 54, 27);
  ctx.fill();
  ctx.restore();
  sparkle(ctx, beside + 34, 299, 13, "#ffffff");
  text(card.tierName, beside + 62, 300, { size: 32, min: 22, weight: 800, width: pill - 82, lines: 1, color: "#1c1c1c" });
  text(card.grade, beside, 368, { size: 54, min: 32, weight: 800, width: RIGHT - beside, lines: 1, color: IVORY });
  text(card.agreement, beside, 428, { size: 34, min: 24, weight: 400, width: RIGHT - beside, lines: 1, color: MUTED });

  // 최애 한마디.
  ctx.fillStyle = "rgba(255,255,255,0.09)";
  round(ctx, LEFT, 472, INNER, 138, 30);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(LEFT + 70, 541, 50, 0, Math.PI * 2);
  ctx.clip();
  cover(ctx, avatar!, LEFT + 20, 491, 100, 100, false);
  ctx.restore();
  ctx.strokeStyle = metal(ctx, card.tier, LEFT + 20, 491, 100, 100);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(LEFT + 70, 541, 52, 0, Math.PI * 2);
  ctx.stroke();
  text(card.summary, LEFT + 146, 521, { size: 34, min: 24, weight: 400, width: INNER - 172, lines: 2, leading: 1.22, color: IVORY });
  text(card.speaker, LEFT + 146, 583, { size: 28, min: 22, weight: 700, width: INNER - 172, lines: 1, color: look.ink });

  // 사주 · 별자리 · 타로 그림 카드 세 장.
  const width = 252;
  const height = 378;
  const gap = (INNER - width * 3) / 2;
  card.picks.forEach((pick, index) => {
    const x = LEFT + index * (width + gap);
    const y = 648;
    ctx.save();
    ctx.shadowColor = look.glow;
    ctx.shadowBlur = card.tier === "bronze" ? 18 : 34;
    ctx.fillStyle = metal(ctx, card.tier, x, y, width, height);
    round(ctx, x - 8, y - 8, width + 16, height + 16, 24);
    ctx.fill();
    ctx.restore();
    ctx.save();
    round(ctx, x, y, width, height, 18);
    ctx.clip();
    cover(ctx, picks[index]!, x, y, width, height, pick.rotate);
    sheen(ctx, card.tier, x, y, width, height);
    ctx.restore();
    const middle = x + width / 2;
    const caption = { weight: 700, width: width + 20, lines: 1, align: "center" } as const;
    text(pick.label, middle, 1070, { ...caption, size: 31, min: 24, color: look.ink });
    text(pick.name, middle, 1121, { ...caption, size: 39, min: 26, weight: 800, color: IVORY });
    text(pick.note, middle, 1171, { ...caption, size: 31, min: 22, weight: 400, color: MUTED });
  });

  // 결과 표: 항목 · 값 · 한 줄.
  const top = 1208;
  const rowHeight = 104;
  const tableHeight = rowHeight * card.rows.length;
  ctx.fillStyle = "rgba(8,8,22,0.46)";
  round(ctx, LEFT, top, INNER, tableHeight, 28);
  ctx.fill();
  ctx.strokeStyle = metal(ctx, card.tier, LEFT, top, INNER, tableHeight);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  card.rows.forEach((row, index) => {
    const middle = top + rowHeight * index + rowHeight / 2;
    if (index) {
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(LEFT + 24, top + rowHeight * index, INNER - 48, 2);
    }
    text(row.label, LEFT + 22, middle, { size: 34, min: 24, weight: 700, width: 146, lines: 2, leading: 1.18, color: look.ink });
    if (row.stars === null) text(row.value, LEFT + 180, middle, { size: row.value.length > 4 ? 36 : 54, min: 24, weight: 800, width: 196, lines: 2, leading: 1.16, color: IVORY });
    else for (let place = 0; place < 5; place++) {
      ctx.fillStyle = place < row.stars ? look.ink : "rgba(255,255,255,0.2)";
      star(ctx, LEFT + 198 + place * 39, middle, 19);
    }
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(LEFT + 390, middle - 34, 2, 68);
    text(row.line, LEFT + 410, middle, { size: 34, min: 26, weight: 400, width: INNER - 430, lines: 2, leading: 1.24, color: IVORY });
  });

  // 분야 점수 네 칸.
  const cell = INNER / card.stats.length;
  card.stats.forEach((stat, index) => {
    const middle = LEFT + cell * index + cell / 2;
    text(stat.label, middle, 1564, { size: 31, min: 25, weight: 700, width: cell - 22, lines: 2, leading: 1.04, color: MUTED, align: "center" });
    text(String(stat.value), middle, 1621, { size: 56, min: 40, weight: 800, width: cell - 18, lines: 1, color: IVORY, align: "center" });
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    round(ctx, middle - 70, 1660, 140, 12, 6);
    ctx.fill();
    const filled = Math.max(12, 140 * Math.max(0, Math.min(100, stat.value)) / 100);
    ctx.fillStyle = metal(ctx, card.tier, middle - 70, 1660, filled, 12);
    round(ctx, middle - 70, 1660, filled, 12, 6);
    ctx.fill();
  });

  // 행운: 색 견본 + 색·물건·방향·시간. 두 줄까지.
  const luckyBox = { size: 33, min: 26, weight: 400, width: INNER - 96, lines: 2, leading: 1.24 } as const;
  const lucky = fitText(ctx, card.lucky.text, luckyBox, locale);
  ctx.font = font(400, lucky.size);
  const luckyWidth = Math.max(...lucky.lines.map(line => ctx.measureText(line).width));
  const luckyLeft = (CARD_WIDTH - luckyWidth - 50) / 2;
  ctx.fillStyle = card.lucky.swatch;
  ctx.beginPath();
  ctx.arc(luckyLeft + 16, 1722, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = IVORY;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(card.lucky.text, luckyLeft + 50 + luckyWidth / 2, 1722, { ...luckyBox, color: IVORY, align: "center" });

  const logoWidth = 156;
  const logoHeight = logoWidth * logo!.naturalHeight / logo!.naturalWidth;
  ctx.drawImage(logo!, (CARD_WIDTH - logoWidth) / 2, 1770, logoWidth, logoHeight);

  for (const [x, y, size] of sparkleSpots.slice(0, look.sparkles)) {
    sparkle(ctx, x, y, size, card.tier === "legend" ? look.metal[(x + y) % (look.metal.length - 1)]! : "#fff8e4");
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error("PNG unavailable")), "image/png");
  });
  return new File([blob], `kyaa-fortune-${card.tier}.png`, { type: "image/png" });
}
