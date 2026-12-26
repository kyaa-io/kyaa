import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "group-chat-room.module.css"), "utf8");
const rule = (selector: string) => {
  const found = [...css.matchAll(/(?:^|\n)\s*([^{}\n]+)\{([^}]*)\}/g)].find((match) => match[1].trim() === selector);
  if (!found) throw new Error(`rule not found: ${selector}`);
  return found[2];
};

describe("채팅 말풍선 줄 배치 (390 에서 긴 메시지가 95px 로 좁아지던 문제)", () => {
  it("말풍선 줄은 넘치면 줄바꿈하고, 시각 글자·⋯ 단추는 줄어들지 않는다", () => {
    expect(rule(".bubbleRow")).toMatch(/flex-wrap:\s*wrap/);
    expect(rule(".stamp")).toMatch(/flex:\s*none/);
    expect(rule(".more")).toMatch(/flex:\s*none/);
  });

  it("말풍선은 줄 폭(100%)과 읽기 폭 중 작은 쪽까지만 넓어진다", () => {
    expect(rule(".bubble")).toMatch(/max-width:\s*min\(var\(--band-read\),\s*100%\)/);
  });
});
