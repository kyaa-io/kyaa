import { describe, expect, it } from "vitest";
import { BURST_MS, coinAt, coinSize, planCoins, STAGGER_MS, TOTAL_MS } from "./ad-reward-motion";

const cases = [
  { name: "390", viewport: { width: 390, height: 844 }, start: { x: 240, y: 470 }, target: { x: 272, y: 381 }, ceiling: 362 },
  { name: "1440", viewport: { width: 1440, height: 900 }, start: { x: 883, y: 499 }, target: { x: 1297, y: 369 }, ceiling: 350 },
];

describe("ad reward coin plan", () => {
  it("sizes coins by screen width: 20–24 on phones, 28–36 on desktops", () => {
    expect(coinSize(390)).toBeGreaterThanOrEqual(20);
    expect(coinSize(390)).toBeLessThanOrEqual(24);
    expect(coinSize(1440)).toBeGreaterThanOrEqual(28);
    expect(coinSize(1440)).toBeLessThanOrEqual(36);
  });

  it("keeps the whole flight within the 600ms reward token with a 40–70ms stagger", () => {
    expect(TOTAL_MS).toBeLessThanOrEqual(600);
    expect(STAGGER_MS).toBeGreaterThanOrEqual(40);
    expect(STAGGER_MS).toBeLessThanOrEqual(70);
  });

  it.each(cases)("at $name the coins are apart at the top of the burst", ({ viewport, start, target, ceiling }) => {
    const plan = planCoins(start, target, viewport, ceiling);
    // 가운데 코인이 꼭대기에 닿은 순간: 다섯 코인이 모두 보이고 서로 지름 이상 떨어져 있다.
    const at = BURST_MS + STAGGER_MS * 2;
    const shown = plan.coins.map((_, index) => coinAt(plan, index, start, target, 16, at)).filter(state => state !== null);
    expect(shown).toHaveLength(5);
    for (let a = 0; a < shown.length; a++) {
      for (let b = a + 1; b < shown.length; b++) {
        const gap = Math.hypot(shown[a]!.x - shown[b]!.x, shown[a]!.y - shown[b]!.y);
        expect(gap).toBeGreaterThanOrEqual((shown[a]!.size + shown[b]!.size) / 2);
      }
    }
  });

  it.each(cases)("at $name the coins stay below the top of the ad card", ({ viewport, start, target, ceiling }) => {
    const plan = planCoins(start, target, viewport, ceiling);
    for (let at = 0; at <= TOTAL_MS; at += 10) {
      plan.coins.forEach((_, index) => {
        const state = coinAt(plan, index, start, target, 16, at);
        if (state) expect(state.y).toBeGreaterThanOrEqual(ceiling);
      });
    }
  });

  it.each(cases)("at $name every coin starts at the click and ends in the badge coin", ({ viewport, start, target, ceiling }) => {
    const plan = planCoins(start, target, viewport, ceiling);
    plan.coins.forEach((coin, index) => {
      expect(coinAt(plan, index, start, target, 16, coin.delay)).toMatchObject({ x: start.x, y: start.y });
      const last = coinAt(plan, index, start, target, 16, coin.delay + 399.9)!;
      expect(Math.hypot(last.x - target.x, last.y - target.y)).toBeLessThan(1);
      expect(coinAt(plan, index, start, target, 16, coin.delay + 400)).toBeNull();
    });
  });
});
