export const christmasSeason = {
  opensAt: "2026-12-01T00:00:00+09:00",
  closesAt: "2026-12-26T00:00:00+09:00",
  holidayDates: ["2026-12-24", "2026-12-25"],
} as const;

/** 12월 풀이가 끝난 뒤 '가까운 달'을 찾는 범위. */
export const nextMonths = ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"] as const;

export function christmasAvailable(preview: boolean, now = Date.now()) {
  return preview || (now >= Date.parse(christmasSeason.opensAt) && now < Date.parse(christmasSeason.closesAt));
}
