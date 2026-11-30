import { expect, it } from "vitest";
import { FPS } from "./engine";
import { runRound, verifyRun } from "./run";
import { play } from "./run-bot";

it("ends a run with no presses and replays to the same score", () => {
  const sim = runRound(100);
  while (!sim.state.done) sim.step();
  const { tick, score } = sim.state;
  expect(sim.state.hearts === 0 || sim.state.fell).toBe(true);
  expect(verifyRun(100, tick, [], score, 600000)).toEqual(sim.state);
  expect(() => verifyRun(100, tick, [], score + 1, 600000)).toThrow();
  expect(() => verifyRun(100, tick, [], score, 1)).toThrow();
  expect(() => verifyRun(100, tick + 1, [], score, 600000)).toThrow();
});

it("lets every course be cleared for two minutes by following the legend", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { sim } = play(seed * 7919, FPS * 120);
    expect([seed, sim.state.tick, sim.state.fell], `seed ${seed}`).toEqual([seed, FPS * 120, false]);
    expect(sim.state.hearts).toBeGreaterThan(0);
  }
});

it("verifies a played run, a run the player left early, and rejects edited presses", () => {
  const { sim, inputs } = play(4242, FPS * 45);
  const { tick, score } = sim.state;
  expect(score).toBeGreaterThan(4000);
  expect(sim.state.fevers).toBeGreaterThan(0);
  expect(verifyRun(4242, tick, inputs, score, 60000).score).toBe(score);
  expect(() => verifyRun(4242, tick, inputs.slice(1), score, 60000)).toThrow();
  expect(() => verifyRun(4242, tick, [[5, 8]], score, 60000)).toThrow();
});

it("replays the Andong finish at 150 seconds using the map seed", async () => {
  const { ANDONG_COURSE } = await import("./content-course");
  const sim = runRound(0, ANDONG_COURSE);
  const { inputs } = play(0, 151 * FPS, sim);
  expect(sim.state.cleared).toBe(true);
  expect(sim.state.tick).toBe(150 * FPS);
  expect(verifyRun(99, sim.state.tick, inputs, sim.state.score, 150000, ANDONG_COURSE)).toEqual(sim.state);
});

it("joins checkpoint presses and rejects edits before the guest boundary", async () => {
  const { ANDONG_COURSE } = await import("./content-course");
  const { verifyGuestCheckpoint, verifyContinuedCourse } = await import("./content-course-replay");
  const sim = runRound(0, ANDONG_COURSE);
  const checkpoint = ANDONG_COURSE.sections[1].endTick;
  const { inputs } = play(0, checkpoint, sim);
  const prefix = { inputs, ticks: checkpoint, score: sim.state.score };
  expect(verifyGuestCheckpoint(prefix, 60000)).toEqual(sim.state);
  expect(() => verifyGuestCheckpoint({ ...prefix, score: prefix.score + 1 }, 60000)).toThrow();
  const rest = play(0, FPS * 150, sim);
  const suffix = { inputs: rest.inputs, ticks: sim.state.tick, score: sim.state.score };
  expect(verifyContinuedCourse(prefix, suffix, 150000)).toEqual(sim.state);
  expect(() => verifyContinuedCourse(prefix, { ...suffix, inputs: [[checkpoint, 1]] }, 150000)).toThrow();
});

it("hangs one scene card per Andong section and derives stars from the replay", async () => {
  const { ANDONG_COURSE, ALL_CARDS, cardCount, courseStars, sectionAt } = await import("./content-course");
  const sim = runRound(0, ANDONG_COURSE);
  const seen = new Set<number>();
  const watched = { ...sim, step(mask?: number) { sim.step(mask); for (const e of sim.entities) if (e.kind === "card") seen.add(e.id); } };
  play(0, FPS * 151, watched as unknown as typeof sim);
  expect(sim.state.cleared).toBe(true);
  expect(seen.size).toBe(5);
  expect(courseStars({ cleared: false, cards: ALL_CARDS, hearts: 3 })).toBe(0);
  expect(courseStars({ cleared: true, cards: 0, hearts: 1 })).toBe(1);
  expect(courseStars({ cleared: true, cards: ALL_CARDS, hearts: 3 })).toBe(3);
  expect(cardCount(0b10101)).toBe(3);
  expect([1, 1800, 1801, 3600, 3601, 9000].map(sectionAt)).toEqual([0, 0, 1, 1, 2, 4]);
});

it("collects a scene card by jumping into it without changing the course", async () => {
  const { ANDONG_COURSE } = await import("./content-course");
  const plain = runRound(0, ANDONG_COURSE);
  play(0, FPS * 151, plain);
  const sim = runRound(0, ANDONG_COURSE);
  const jumper = { ...sim, step(mask = 0) {
    const card = sim.entities.find((e) => e.kind === "card" && !e.gone);
    const reach = card ? card.x - (sim.state.distance + 40) : 999;
    const clear = !sim.entities.some((e) => !e.gone && e.kind !== "card" && e.kind !== "note" && e.x > sim.state.distance + 20 && e.x < sim.state.distance + 190);
    sim.step(mask || (sim.state.grounded && reach < 28 && reach > 0 && clear ? 1 : 0));
  } };
  play(0, FPS * 151, jumper as unknown as typeof sim);
  expect(sim.state.cards).toBeGreaterThan(0);
  expect(sim.state.cleared).toBe(plain.state.cleared);
});
