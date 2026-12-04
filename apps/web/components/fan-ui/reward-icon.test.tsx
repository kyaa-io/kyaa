import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { REWARD_ICON_SRC, RewardIcon } from "./reward-icon";

describe("RewardIcon", () => {
  it.each(["point", "heart", "ticket", "stamp"] as const)("uses the shared %s asset and preserves accessibility and dimensions", (kind) => {
    const { container } = render(<RewardIcon kind={kind} size={24} alt="reward" />);
    const image = container.querySelector("img")!;
    expect(image.getAttribute("src")).toBe(REWARD_ICON_SRC[kind]);
    expect(image.getAttribute("width")).toBe("24");
    expect(image.getAttribute("height")).toBe("24");
    expect(image.getAttribute("alt")).toBe("reward");
  });
});

// 대표 12/03 196847: the pink 3D rubber stamp was rejected as the stamp-count mark; 대표 12/04 197331: so was the ring-and-star postmark
// (stamp-count-v1). Every stamp count goes through RewardIcon's inked seal imprint; no screen may point at either old mark again.
describe("stamp-count mark", () => {
  it("is the inked seal imprint, and no source file uses the rejected 3D rubber stamp or star postmark", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    expect(REWARD_ICON_SRC.stamp).toBe("/images/stamps/stamp-count-v2.svg");
    const root = join(__dirname, "..", "..");
    const hits: string[] = [];
    const walk = (dir: string) => { for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name === "public" || name.startsWith(".")) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(tsx?|css)$/.test(name) && !name.endsWith(".test.tsx") && /glyph-stamp-|stamp-count-v1/.test(readFileSync(path, "utf8"))) hits.push(path);
    } };
    for (const dir of ["app", "components", "features"]) walk(join(root, dir));
    expect(hits).toEqual([]);
  });
});
