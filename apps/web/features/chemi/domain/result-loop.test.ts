import { describe, expect, it } from "vitest";
import { contentCells, creatorCells, entryHref, resultHref, type LoopState } from "./result-loop";

const state: LoopState = {
  matchAvailable: true,
  readings: [{ content: "saju", character: "elina", readingId: "r-saju" }],
  seen: [{ content: "fortune", character: "elina" }, { content: "saju", character: "elina" }, { content: "run", character: "yuna" }],
  rewardable: ["elina", "yuna"],
};

describe("creatorCells", () => {
  it("leaves out the creator on screen and marks today's seen creators instead of points", () => {
    expect(creatorCells("fortune", "changha", state)).toEqual([
      { creator: "elina", seen: true, points: false },
      { creator: "yuna", seen: false, points: true },
    ]);
  });

  it("shows no points without a passport, for games, or before the state is known", () => {
    expect(creatorCells("tarot", "changha", { ...state, rewardable: [] }).some((cell) => cell.points)).toBe(false);
    expect(creatorCells("run", "changha", state)).toEqual([
      { creator: "elina", seen: false, points: false },
      { creator: "yuna", seen: true, points: false },
    ]);
    expect(creatorCells("saju", "yuna", undefined)).toEqual([
      { creator: "changha", seen: false, points: false },
      { creator: "elina", seen: false, points: false },
    ]);
  });

  it("offers all three when the result belongs to none of them", () => {
    expect(creatorCells("fortune", "dosa", undefined)).toHaveLength(3);
  });
});

describe("contentCells", () => {
  it("puts contents not done today first and keeps the home order inside each group", () => {
    const cells = contentCells("fortune", state, true);
    expect(cells.map((cell) => [cell.content, cell.done])).toEqual([
      ["star", false], ["tarot", false], ["match", false], ["saju", true], ["run", true],
    ]);
    expect(cells.find((cell) => cell.content === "saju")?.saved?.readingId).toBe("r-saju");
  });

  it("drops the matching game while it has no photos and lists every content for a screen outside chemi", () => {
    expect(contentCells("run", undefined, false).map((cell) => cell.content)).toEqual(["fortune", "saju", "star", "tarot"]);
    expect(contentCells(null, undefined, true)).toHaveLength(6);
  });
});

it("builds the addresses the content screens already read", () => {
  expect(resultHref("star", "ko", "yuna", "r1")).toBe("/chemi/star?locale=ko&c=yuna&step=result&r=r1");
  expect(entryHref("run", "ja", "elina")).toBe("/chemi/games/run?locale=ja&c=elina");
  expect(entryHref("tarot", "en", "dosa")).toBe("/chemi/tarot?locale=en");
});
