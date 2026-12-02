import { beforeEach, describe, expect, it } from "vitest";
import { ANNOUNCEMENT_WINDOW_MS, announcementActive, claimAutoModalSlot, resetAutoModalSlotForTests } from "./auto-modal-policy";

const published = "2026-10-09T11:56:37.466+00:00";
const at = Date.parse(published);

describe("announcementActive", () => {
  it("is active for three days after the results go out and ends after that", () => {
    expect(announcementActive(published, at)).toBe(true);
    expect(announcementActive(published, at + ANNOUNCEMENT_WINDOW_MS - 1)).toBe(true);
    expect(announcementActive(published, at + ANNOUNCEMENT_WINDOW_MS)).toBe(false);
  });
  it("is the 12/02 case: results published 54 days earlier no longer show", () => {
    expect(announcementActive(published, Date.parse("2026-12-02T00:06:00+09:00"))).toBe(false);
  });
  it("ignores missing, malformed and future dates", () => {
    expect(announcementActive(null, at)).toBe(false);
    expect(announcementActive(undefined, at)).toBe(false);
    expect(announcementActive("soon", at)).toBe(false);
    expect(announcementActive(published, at - 1)).toBe(false);
  });
});

describe("claimAutoModalSlot", () => {
  beforeEach(() => resetAutoModalSlotForTests());
  it("gives one auto modal per session and lets the holder keep re-checking", () => {
    expect(claimAutoModalSlot("a")).toBe(true);
    expect(claimAutoModalSlot("a")).toBe(true);
    expect(claimAutoModalSlot("b")).toBe(false);
  });
  it("keeps the slot after a reload in the same tab so a closed notice does not return", () => {
    expect(claimAutoModalSlot("a")).toBe(true);
    // A reload drops module memory but keeps sessionStorage.
    const stored = window.sessionStorage.getItem("kyaa:auto-modal:session");
    expect(stored).toBe("a");
  });
});

describe("자동 창은 모두 공통 규칙을 거친다 (FB-1202-MODAL-AUDIT 계약)", () => {
  // 사용자가 열지 않았는데 저절로 뜨는 창은 이 목록에 있어야 하고, 목록의 파일은 claimAutoModalSlot 을 불러야 한다.
  // 새 자동 창을 만들면 이 목록에 추가한다(빠지면 한 세션 한 창 규칙을 몰래 우회하게 된다).
  const autoModalSources = [
    "features/groups/ui/page-notice-modal.tsx",
    "components/banner-slot/member-event-popup.tsx",
    "components/banksy-promotion/banksy-promotion.tsx",
    "features/fanpage/ui/cheer-event.tsx",
    "features/passport/ui/passport-mission-book.tsx",
  ];
  it.each(autoModalSources)("%s 가 claimAutoModalSlot 을 쓴다", async source => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    expect(readFileSync(resolve(__dirname, "../..", source), "utf8")).toContain("claimAutoModalSlot(");
  });
});
