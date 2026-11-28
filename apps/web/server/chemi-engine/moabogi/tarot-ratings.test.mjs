import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const json = file => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
test("every card in the published deck has two valid orientation ratings", () => {
  const ratings = json("./tarot-ratings.json");
  const cards = json("../../../content/chemi/tarot/cards.json");
  assert.equal(ratings.length, 78);
  assert.deepEqual(ratings.map(row => row.id), cards.map(card => card.id));
  for (const [index, row] of ratings.entries()) {
    assert.equal(row.id, index);
    for (const value of [row.upright, row.reversed]) {
      assert.ok(["good", "neutral", "caution"].includes(value));
    }
  }
});
