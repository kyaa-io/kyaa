import { FPS } from "./engine";

/** Chapter order and source offsets from the Andong editing guide. */
export const ANDONG_COURSE = {
  id: "andong",
  videoId: "JHh74aQCwaQ",
  seed: 1125,
  sections: [
    { id: "yangpyeong", sourceSeconds: 341, endTick: 30 * FPS },
    { id: "festival", sourceSeconds: 505, endTick: 60 * FPS },
    { id: "hotel", sourceSeconds: 565, endTick: 90 * FPS },
    { id: "hahoe", sourceSeconds: 684, endTick: 120 * FPS },
    { id: "wolyeonggyo", sourceSeconds: 909, endTick: 150 * FPS },
  ],
} as const;

export const COURSE_SECTIONS = ANDONG_COURSE.sections.length;
export const ALL_CARDS = (1 << COURSE_SECTIONS) - 1;

/** Which of the five sections a tick belongs to (0-based). */
export function sectionAt(tick: number) {
  const index = ANDONG_COURSE.sections.findIndex((section) => tick <= section.endTick);
  return index < 0 ? COURSE_SECTIONS - 1 : index;
}

export function cardCount(cards: number) {
  let count = 0;
  for (let i = 0; i < COURSE_SECTIONS; i++) if (cards & (1 << i)) count++;
  return count;
}

/** One star for reaching the finish, one for all five cards, one for finishing with all three hearts. */
export function courseStars(state: { cleared: boolean; cards: number; hearts: number }) {
  if (!state.cleared) return 0;
  return 1 + Number(state.cards === ALL_CARDS) + Number(state.hearts === 3);
}
