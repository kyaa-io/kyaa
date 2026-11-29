/** 글 본문 그림의 모양. 대표 11/29 195338: 세로 그림이 열 전체 폭으로 커져 화면보다 길어지지 않게 한다.
 *  `portrait`: 높이가 폭의 1.25배 이상. 세로 영상처럼 비율을 지킨 채 열 폭·화면 높이 70% 안에 둔다.
 *  `tall`: 높이가 폭의 3배 이상인 긴 안내 그림. 글자가 작아지지 않게 열 폭 그대로 두고 상한을 걸지 않는다.
 *  크기를 모르면(0·없음) 모양을 정하지 않는다. */
export type BodyImageShape = "portrait" | "tall";

export const PORTRAIT_FROM = 1.25;
export const TALL_FROM = 3;

export function bodyImageShape(width: number | null | undefined, height: number | null | undefined): BodyImageShape | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  const ratio = height / width;
  return ratio >= TALL_FROM ? "tall" : ratio >= PORTRAIT_FROM ? "portrait" : undefined;
}
