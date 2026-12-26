import { describe, expect, it } from "vitest";
import { reachText, type ReachKey } from "./reach-copy";
import { reachSource } from "./reach-source";

describe("friends screen copy", () => {
  it("shows the friends tabs in Mongolian instead of English", () => {
    expect(reachText("mn", "tabMessages")).toBe("Мессеж");
    expect(reachText("mn", "tabRequests")).toBe("Хүсэлт");
  });

  it("has Mongolian text for every message of the table", () => {
    for (const key of Object.keys(reachSource) as ReachKey[]) {
      const text = reachText("mn", key);
      expect(text, key).toMatch(/[А-Яа-яӨөҮүЁё]/);
      expect(text, key).not.toBe(reachSource[key].en);
    }
  });
});
