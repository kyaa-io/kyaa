export const creators = ["changha", "elina", "yuna"] as const;
export type CreatorChoice = (typeof creators)[number];

/** 최애 고르기가 먼저 필요한 풀이. 주소는 `/chemi/<이름>` 이다. */
export type ChoiceContent = "fortune" | "saju" | "star" | "tarot" | "tarot/spread" | "moabogi";
export const choiceContents: readonly ChoiceContent[] = ["fortune", "saju", "star", "tarot", "tarot/spread", "moabogi"];

export function needsCreatorChoice(character: string | undefined, restoring: boolean) {
  if (restoring) return false;
  return !creators.some((creator) => creator === character);
}

/** 고른 최애로 들어가는 주소. `?c=` 로 바로 들어온 것과 같은 모양이다. */
export function creatorChoiceHref(content: ChoiceContent, locale: string, creator: CreatorChoice) {
  return `/chemi/${content}?locale=${locale}&c=${creator}`;
}

/** 케미 목록·배너의 풀이 주소(`/chemi/fortune?locale=ko`)가 최애 고르기가 필요한 풀이면 그 이름. 저장된 결과로 가는 주소(`c=` 있음)는 null. */
export function choiceContentOf(href: string | null): ChoiceContent | null {
  if (!href) return null;
  const [path, query = ""] = href.split("?");
  if (new URLSearchParams(query).has("c")) return null;
  const name = path.replace(/^\/chemi\//, "");
  return choiceContents.find((content) => content === name) ?? null;
}
