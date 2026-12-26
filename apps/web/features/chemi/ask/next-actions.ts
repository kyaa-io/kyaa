import { z } from "zod";
import { LOOP_CONTENTS, type LoopContent } from "@/features/chemi/domain/result-loop";

/**
 * 질문하기 답 끝의 활동 행(A2UI-CHEMI-ASK-ACTION-ROWS-P1, DEV 시험). 모델은 A2UI v1.0 `createSurface` 메시지 한 줄로
 * 이 카탈로그의 조각 `ChemiNextAction` 만 0~2개 보낸다. 조각에는 활동 번호와 순서뿐이고, 문구(13개 언어)와 이동 주소는
 * 앱이 활동 번호로 고른다(result-loop 의 이름표·entryHref).
 * 검증은 엄격하다: 다른 카탈로그·모르는 조각·모르는 속성·모르는 활동·3개 이상·겹침이 하나라도 있으면 메시지 전체를 버린다.
 * 서버(ai-answer)가 한 번, 화면이 받은 응답을 다시 한 번 같은 함수로 본다.
 * 공식 렌더러(@a2ui/react) 대신 이 얇은 판독기를 쓰는 이유: 공식 패키지는 gzip 108KB 를 더하고 zod 3 을 따로 들고 온다.
 * 조각이 한 종이라 루트 그릇(`root`) 없이 나란한 행 목록으로 읽는다.
 */
export const ASK_NEXT_CATALOG = "https://kyaa.io/a2ui/catalogs/chemi-ask-next/v1";
export const ASK_NEXT_SURFACE = "chemi-ask-next";
export const ASK_NEXT_MAX = 2;

const action = z.strictObject({
  id: z.string().regex(/^[a-z0-9_-]{1,20}$/),
  component: z.literal("ChemiNextAction"),
  activityId: z.enum(LOOP_CONTENTS),
  order: z.union([z.literal(1), z.literal(2)]),
});

const message = z.strictObject({
  version: z.literal("1.0"),
  createSurface: z.strictObject({
    surfaceId: z.literal(ASK_NEXT_SURFACE),
    catalogId: z.literal(ASK_NEXT_CATALOG),
    components: z.array(action).max(ASK_NEXT_MAX),
  }),
});
export type AskNextMessage = z.infer<typeof message>;

/** 통과하면 순서대로 정렬한 활동 목록(0~2개), 아니면 null. 지금 보고 있는 풀이(`current`)를 권하는 조각도 버린다. */
export function askNextActions(value: unknown, current: string): LoopContent[] | null {
  const parsed = message.safeParse(value);
  if (!parsed.success) return null;
  const components = parsed.data.createSurface.components;
  const unique = (values: unknown[]) => new Set(values).size === values.length;
  if (!unique(components.map((item) => item.id)) || !unique(components.map((item) => item.order))
    || !unique(components.map((item) => item.activityId)) || components.some((item) => item.activityId === current)) return null;
  if (components.some((item) => item.order > components.length)) return null;
  return [...components].sort((a, b) => a.order - b.order).map((item) => item.activityId);
}

/** 통과한 활동 목록을 화면에 보낼 메시지로 다시 쓴다(모델이 쓴 글자를 그대로 넘기지 않는다). */
export function askNextMessage(activities: readonly LoopContent[]): AskNextMessage {
  return {
    version: "1.0",
    createSurface: {
      surfaceId: ASK_NEXT_SURFACE,
      catalogId: ASK_NEXT_CATALOG,
      components: activities.map((activityId, index) => ({
        id: `a${index + 1}`, component: "ChemiNextAction", activityId, order: (index + 1) as 1 | 2,
      })),
    },
  };
}
