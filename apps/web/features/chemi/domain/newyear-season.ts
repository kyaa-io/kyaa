export const season = {
  opens: "2026-12-26T00:00:00+09:00",
  closes: "2027-02-08T00:00:00+09:00",
  monthlyPriceKrw: 1900,
} as const;

export function seasonOpen(now: Date) {
  return +now >= Date.parse(season.opens) && +now < Date.parse(season.closes);
}

/** 크리스마스편과 같은 스위치: DEV·미리보기는 늘 열고, 운영은 공개 기간에만 연다. */
export function newYearAvailable(preview: boolean, now = new Date()) {
  return preview || seasonOpen(now);
}
