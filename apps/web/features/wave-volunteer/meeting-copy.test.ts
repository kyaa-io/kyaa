import { describe, expect, it } from "vitest";
import { meetingCopy, meetingPeopleRows } from "./meeting-copy";

describe("함께하는 사람 table rows (Figma 58:665)", () => {
  it("round 1 ends with the check-in row, in Korean and English", () => {
    expect(meetingPeopleRows(1, meetingCopy.ko, 50, "ko").map(row => row.slice(1))).toEqual([
      ["호스트", "Kyaa"], ["게스트", "나영석 PD"], ["TikTok LIVE", "창하 · 위나"], ["참가자", "체크인 50명"],
    ]);
    expect(meetingPeopleRows(1, meetingCopy.en, 1234, "en").at(-1)).toEqual(["participants", "Participants", "1,234 checked in"]);
  });
  it("keeps the row at 0 people and leaves it out only when the count is unknown", () => {
    expect(meetingPeopleRows(1, meetingCopy.ko, 0, "ko").at(-1)).toEqual(["participants", "참가자", "체크인 0명"]);
    expect(meetingPeopleRows(1, meetingCopy.ko, null, "ko")).toHaveLength(3);
  });
  it("round 2 has no check-in row", () => {
    expect(meetingPeopleRows(2, meetingCopy.ko, 50, "ko").map(row => row[0])).toEqual(["host", "organization", "partner"]);
  });
});
