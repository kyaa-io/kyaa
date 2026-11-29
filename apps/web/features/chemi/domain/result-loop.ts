import { z } from "zod";
import { entries, EARN } from "@/app/chemi/contents";

/** 결과 끝 목록이 다루는 콘텐츠. 이름은 DB 의 풀이·게임 이름과 같다. */
export const LOOP_CONTENTS = ["fortune", "saju", "star", "tarot", "match", "run"] as const;
export type LoopContent = (typeof LOOP_CONTENTS)[number];
export type LoopGame = "match" | "run";
export const isLoopGame = (content: LoopContent): content is LoopGame => content === "match" || content === "run";

export const LOOP_CREATORS = ["changha", "elina", "yuna"] as const;
export type LoopCreator = (typeof LOOP_CREATORS)[number];
const isLoopCreator = (value: string | undefined): value is LoopCreator =>
  LOOP_CREATORS.some((creator) => creator === value);

const content = z.enum(LOOP_CONTENTS);

/** GET /api/chemi/loop 응답. 로그인하지 않았으면 matchAvailable 만 온다. */
export const loopStateSchema = z.object({
  matchAvailable: z.boolean(),
  readings: z.array(z.object({ content, character: z.string(), readingId: z.string() })).default([]),
  seen: z.array(z.object({ content, character: z.string() })).default([]),
  rewardable: z.array(z.string()).default([]),
});
export type LoopState = z.infer<typeof loopStateSchema>;

/** 케미 입구 목록(contents.ts)과 같은 순서·그림·주소. thumb 는 입구 목록 그림의 이름이다. */
export const LOOP_ITEMS = entries.map(([thumb, , path]) => ({ thumb, path, content: EARN[thumb][0] as LoopContent }));
export type LoopItem = (typeof LOOP_ITEMS)[number];
const pathOf = (target: LoopContent) => LOOP_ITEMS.find((item) => item.content === target)!.path;

export function entryHref(target: LoopContent, locale: string, character?: string) {
  const query = new URLSearchParams({ locale });
  if (isLoopCreator(character)) query.set("c", character);
  return `${pathOf(target)}?${query}`;
}

export function resultHref(target: LoopContent, locale: string, character: string, readingId: string) {
  return `${pathOf(target)}?${new URLSearchParams({ locale, c: character, step: "result", r: readingId })}`;
}

export type CreatorCell = { creator: LoopCreator; seen: boolean; points: boolean };

/** 다른 최애 칸. 3P 는 풀이 콘텐츠에서, 아직 안 본 최애에게만 표시한다(게임은 포인트를 주지 않는다). */
export function creatorCells(current: LoopContent, character: string | undefined, state: LoopState | undefined): CreatorCell[] {
  return LOOP_CREATORS.filter((creator) => creator !== character).map((creator) => {
    const seen = Boolean(state?.seen.some((row) => row.content === current && row.character === creator));
    return { creator, seen, points: !seen && !isLoopGame(current) && Boolean(state?.rewardable.includes(creator)) };
  });
}

export type ContentCell = LoopItem & { done: boolean; saved?: LoopState["readings"][number] };

/** 다른 콘텐츠 칸. 오늘 아직 안 한 것이 앞이고, 같은 묶음 안에서는 입구 목록 순서를 지킨다. */
export function contentCells(current: LoopContent | null, state: LoopState | undefined, matchAvailable: boolean): ContentCell[] {
  const cells = LOOP_ITEMS
    .filter((item) => item.content !== current && (item.content !== "match" || matchAvailable))
    .map((item) => {
      const saved = state?.readings.find((row) => row.content === item.content);
      const done = Boolean(saved) || (isLoopGame(item.content) && Boolean(state?.seen.some((row) => row.content === item.content)));
      return { ...item, done, saved };
    });
  return [...cells.filter((cell) => !cell.done), ...cells.filter((cell) => cell.done)];
}
