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

// 대표 12/03 196847: the pink 3D rubber stamp was rejected as the stamp-count mark. Every stamp count goes through RewardIcon's flat
// postmark; no screen may point at the old glyph again.
describe("stamp-count mark", () => {
  it("is the flat postmark, and no source file uses the rejected 3D rubber stamp", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    expect(REWARD_ICON_SRC.stamp).toBe("/images/stamps/stamp-count-v1.svg");
    const root = join(__dirname, "..", "..");
    const hits: string[] = [];
    const walk = (dir: string) => { for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name === "public" || name.startsWith(".")) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(tsx?|css)$/.test(name) && !name.endsWith(".test.tsx") && readFileSync(path, "utf8").includes("glyph-stamp-")) hits.push(path);
    } };
    for (const dir of ["app", "components", "features"]) walk(join(root, dir));
    expect(hits).toEqual([]);
  });
});
