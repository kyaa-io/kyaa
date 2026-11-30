import type { AppLocale } from "./locales";

/** 한글(자모·음절) 글자. 화면 한글 검사와 원문 표식이 같은 범위를 쓴다. */
export const HANGUL_PATTERN = /[ᄀ-ᇿ㄰-㆏ꥠ-꥿가-힣ힰ-퟿]/;

export function hasHangul(text: string): boolean {
  return HANGUL_PATTERN.test(text);
}

/** 한국어가 아닌 화면에 남는 한글 원문(또는 번역문 속 원문 해시태그)을 둔 칸의 속성. 화면 한글 검사는 이 칸과 같은 묶음(`data-original-scope`)에 원문 표식·번역 버튼이 함께 있을 때만 넘어간다. */
export function originalContentProps(shown: string, locale: AppLocale): { "data-original-content"?: "" } {
  return locale !== "ko" && hasHangul(shown) ? { "data-original-content": "" } : {};
}
