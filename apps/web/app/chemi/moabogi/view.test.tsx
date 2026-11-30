import { existsSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { branches } from "../saju/chart";
import { zodiacSigns } from "../star/copy";
import { fitText, wrapLines } from "./card-canvas";
import { cardTier, dayArt, faceArt, fortuneCardAlt, fortuneCardModel, frameArt, signArt, type OverviewResult } from "./card-model";
import { localizedTarot, localizedTarotLocales } from "./tarot-names";
import { OverviewView } from "./view";
import { levelLabel } from "@/features/passport/domain/passport-read-model";
import { PLATFORM_FAN_TIERS } from "@/features/rankings/domain/types";

// jsdom 에는 캔버스가 없다. 그림은 실제 앱 캡처로 확인하고, 여기서는 카드에 들어가는 값과 화면 구성을 본다.
vi.mock("./card-canvas", async (original) => ({
  ...await original<typeof import("./card-canvas")>(),
  renderFortuneCard: vi.fn(() => new Promise<File>(() => {})),
}));

const locales = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "fr", "id", "mn", "pt", "ru", "th", "vi"] as const;
const result = {
  state: "result", day: "2026-11-30", summary: "Good flow.", cardName: "Page of Cups · Kind news", sunSigns: ["taurus"],
  overview: {
    score: 63, grade: { min: 80, max: 89, name: "좋은 날" }, signals: [false, false, true], agreement: 1,
    fields: { love: 26, money: 51, work: 35, people: 58 },
    fortune: {
      score: 77, grade: { min: 70, max: 79, name: "무난한 날" },
      fields: { love: 60, money: 70, work: 66, rest: 55, people: 72, fandom: 81 },
      periods: { morning: 58, afternoon: 72, night: 80 },
      luck: { color: "검정", number: 1, direction: "북", item: "물병", luckyHour: { start: 19, end: 21 }, restHour: null },
      evidence: { dayPillar: "정미", relation: "반합", stage: "목욕", tenGod: "비견" },
    },
    star: { stars: { overall: 3 }, reasons: [{ body: "Saturn", target: "Mercury", angle: 90, hour: 15, applying: true, score: 2, exitDate: "2026-12-20" }] },
    tarot: { card: 3, reversed: false, rating: "good" },
  },
} as unknown as OverviewResult;

const load = async (locale: string) => (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default;
const asset = (src: string) => path.join(process.cwd(), "public", src);

for (const locale of locales) {
  it(`${locale}: 카드에 머리·그림 세 장·결과 표·분야 점수가 빈 자리표시 없이 그 언어로 들어간다`, async () => {
    const catalog = await load(locale);
    const card = fortuneCardModel(result, catalog, locale, "elina", locale === "ko" ? "보석" : "Mina");
    expect(card.tier).toBe("epic");
    expect(card.picks.map(pick => pick.art)).toEqual(["/chemi/moabogi/day-08-v1.webp", "/chemi/moabogi/sign-taurus-v1.webp", "/chemi/tarot/card-03.webp"]);
    for (const src of [...card.picks.map(pick => pick.art), card.avatar, frameArt(card.tier)]) expect(existsSync(asset(src)), src).toBe(true);
    expect(card.rows).toHaveLength(3);
    expect(card.rows[1]!.stars).toBe(3);
    expect(card.stats.map(stat => stat.value)).toEqual([26, 51, 35, 58]);
    const text = fortuneCardAlt(card);
    expect(text).toContain(card.owner!);
    // 최애 한마디는 따옴표로 감싸고 이름을 붙인다(기획 04-1 공유 카드).
    expect(card.summary).toMatch(/^[“「«].*[”」»]$/);
    expect(card.speaker).toBeTruthy();
    expect(text).toContain(`${card.summary} ${card.speaker}`);
    // 태국어 날짜는 불기로 적는다.
    expect(text).toContain(locale === "th" ? "2569" : "2026");
    expect(text).not.toMatch(/[{}]|undefined|null|NaN/);
    if (locale !== "ko") expect(text).not.toMatch(/[가-힣]/);

    const view = render(<OverviewView data={result} copy={catalog} locale={locale} character="elina" nickname={null} retry={() => {}} login={() => {}} />);
    const rows = view.container.querySelectorAll("nav a");
    expect([...rows].map(row => row.getAttribute("href"))).toEqual(
      ["fortune", "saju", "star", "tarot"].map(name => `/chemi/${name}?locale=${locale}&c=elina`));
    expect(screen.getByRole("button", { name: catalog.readingUi.saveResultImage })).toBeTruthy();
    expect(view.container.textContent).not.toMatch(/[{}]|undefined|null/);
    if (locale !== "ko") expect(view.container.textContent).not.toMatch(/[가-힣]/);
    view.unmount();
  });
}

it("타로 이름: 풀이 글이 없는 10개 언어는 78장 모두 그 언어 이름이 있고 서로 겹치지 않는다", () => {
  expect(localizedTarotLocales.sort()).toEqual(locales.filter(locale => !["ko", "en", "mn"].includes(locale)).sort());
  for (const locale of localizedTarotLocales) {
    const names = Array.from({ length: 78 }, (_, card) => localizedTarot(card, locale)!);
    expect(new Set(names.map(item => item.name)).size, locale).toBe(78);
    for (const item of names) expect(`${item.name} ${item.keyword}`).not.toMatch(/undefined|[가-힣]/);
  }
  expect(localizedTarot(71, "ja")!.name).toBe("ペンタクルの8");
  expect(localizedTarot(49, "es")!.name).toBe("Rey de Copas");
  expect(localizedTarot(50, "fr")!.name).toBe("As d’Épées");
  expect(localizedTarot(3, "zh-Hant")!.name).toBe("皇后");
  expect(localizedTarot(71, "ko")).toBeNull();
});

it("별명이 없으면 이름 자리를 비우지 않고 날짜만 적는다", async () => {
  const card = fortuneCardModel(result, await load("ko"), "ko", "elina", null);
  expect(card.owner).toBeNull();
  expect(card.date).toBe("2026년 11월 30일");
});

it("등급은 총점 등급 이름을 따른다", () => {
  expect([50, 60, 70, 80, 90].map(cardTier)).toEqual(["normal", "normal", "rare", "epic", "legend"]);
});

it("카드 등급 이름은 13개 언어 모두 패스포트 등급 이름과 겹치지 않는다", async () => {
  for (const locale of locales) {
    const { home } = await load(locale);
    const passport = PLATFORM_FAN_TIERS.flatMap(tier => [tier, levelLabel(locale, tier)]).map(name => name.toLowerCase());
    const cards = [home.overviewCardNormal, home.overviewCardRare, home.overviewCardEpic, home.overviewCardLegend];
    expect(new Set(cards).size, locale).toBe(4);
    for (const name of cards) expect(passport, `${locale} ${name}`).not.toContain(name.toLowerCase());
  }
});

it("띠 12장·별자리 12장·등급 바탕 4장·최애 얼굴 4장이 모두 있다", () => {
  const all = [...branches.map((_, index) => dayArt(index)), ...zodiacSigns.map(signArt),
    ...(["normal", "rare", "epic", "legend"] as const).map(frameArt), ...["changha", "elina", "yuna", "dosa"].map(faceArt)];
  expect(all.filter(src => !existsSync(asset(src)))).toEqual([]);
});

it("시각을 몰라 태양 별자리가 둘이면 두 이름을 함께 적는다", async () => {
  const card = fortuneCardModel({ ...result, sunSigns: ["aries", "taurus"] }, await load("ko"), "ko", "elina", null);
  expect(card.picks[1].name).toBe("양자리 또는 황소자리");
});

it("카드의 그림·한 줄은 그날 값에서만 나와 생일이 다르면 달라진다(누구에게나 맞는 문장 금지)", async () => {
  const catalog = await load("ko");
  const other = structuredClone(result) as unknown as { sunSigns: string[]; overview: { fortune: { fields: Record<string, number>; evidence: Record<string, string> }; star: { reasons: Record<string, unknown>[] } } };
  other.sunSigns = ["leo"];
  other.overview.fortune.fields = { love: 80, money: 55, work: 58, rest: 52, people: 60, fandom: 51 };
  other.overview.fortune.evidence.dayPillar = "갑자";
  other.overview.star.reasons[0] = { body: "Venus", target: "Sun", angle: 120, hour: 9, applying: true, score: 3, exitDate: "2026-12-05" };
  const a = fortuneCardModel(result, catalog, "ko", "elina", null);
  const b = fortuneCardModel(other as unknown as OverviewResult, catalog, "ko", "elina", null);
  for (let index = 0; index < 2; index++) {
    expect(a.picks[index]!.art).not.toBe(b.picks[index]!.art);
    expect(a.rows[index]!.line).not.toBe(b.rows[index]!.line);
  }
});

it("긴 낱말은 두 줄 칸에서도 중간에서 끊지 않고 글자를 줄여 담는다", () => {
  // 글자 폭 = 글자 크기의 절반으로 재는 가짜 캔버스.
  const fake = { font: "", measureText(value: string): { width: number } { return { width: value.length * Number(/(\d+)px/.exec(fake.font)![1]) / 2 }; } };
  const ctx = fake as unknown as CanvasRenderingContext2D;
  expect(fitText(ctx, "Relationships", { size: 31, min: 25, weight: 700, width: 190, lines: 2 }, "en")).toEqual({ size: 29, lines: ["Relationships"] });
});

it("줄 나눔: 한국어는 어절째, 띄어쓰기 없는 태국어는 낱말 경계, 긴 한 낱말은 글자로 나눈다", () => {
  const width = (value: string) => Array.from(value).length;
  expect(wrapLines("오늘은 익숙한 일부터 천천히 해봐요.", 10, width, "ko")).toEqual(["오늘은 익숙한", "일부터 천천히", "해봐요."]);
  const thai = wrapLines("วันนี้เป็นวันที่ดีสำหรับแฟนคลับ", 12, width, "th");
  expect(thai.length).toBeGreaterThan(1);
  expect(thai.join("")).toBe("วันนี้เป็นวันที่ดีสำหรับแฟนคลับ");
  expect(wrapLines("abcdefghij", 4, width, "en")).toEqual(["abcd", "efgh", "ij"]);
  expect(wrapLines("Good day, friend.", 9, width, "en")).toEqual(["Good day,", "friend."]);
  expect(wrapLines("« du jour. »", 11, width, "fr").at(-1)).toBe("jour. »");
  expect(wrapLines("時間 9:00–11:00", 12, width, "ja").at(-1)).toBe("9:00–11:00");
});
