import { chemiPreview } from "./availability";

export const season = {
  opens: "2026-12-26T00:00:00+09:00",
  closes: "2027-02-08T00:00:00+09:00",
  monthlyPriceKrw: 1900,
} as const;

export function seasonOpen(now: Date) {
  return +now >= Date.parse(season.opens) && +now < Date.parse(season.closes);
}

export function newYearAvailable(now = new Date()) {
  return chemiPreview() && (seasonOpen(now) || process.env.CHEMI_NEWYEAR_PREVIEW === "true");
}
