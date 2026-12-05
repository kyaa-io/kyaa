import { parseAppLocale } from "@/i18n/locales";

// Percentages of the square room artwork. The head is the pillow center;
// the mattress rectangle covers the visible top and stops before the bed foot.
export const ROOM_BEDS = {
  changha: {
    baby: { mattress: [2, 46, 27, 26], head: [15, 45] },
    kid: { mattress: [2, 47, 27, 25], head: [15, 46] },
    star: { mattress: [2, 47, 27, 25], head: [15, 46] },
  },
  elina: {
    baby: { mattress: [2, 49, 27, 26], head: [15, 48] },
    kid: { mattress: [2, 49, 27, 25], head: [15, 48] },
    star: { mattress: [2, 49, 27, 25], head: [15, 48] },
  },
  yuna: {
    baby: { mattress: [2, 51, 27, 24], head: [15, 48] },
    kid: { mattress: [2, 50, 27, 25], head: [15, 48] },
    star: { mattress: [2, 50, 27, 25], head: [15, 48] },
  },
} as const;

export function getBabyBed(character: string, stage: string) {
  if (stage !== "baby" || !Object.hasOwn(ROOM_BEDS, character)) return undefined;
  return ROOM_BEDS[character as keyof typeof ROOM_BEDS].baby;
}

const labels = {
  ko: "침대",
  mn: "Ор",
  en: "Bed",
  ja: "ベッド",
  "zh-Hans": "床",
  "zh-Hant": "床",
  es: "Cama",
  id: "Tempat tidur",
  vi: "Giường",
  th: "เตียง",
  pt: "Cama",
  fr: "Lit",
  ru: "Кровать",
};

export const bedLabel = (locale: string) => labels[parseAppLocale(locale)];
