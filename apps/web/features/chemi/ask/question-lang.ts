import type { AppLocale } from "@/i18n/locales";

/**
 * 질문 글이 일본어나 중국어면 그 언어(`ja`·`zh`), 아니면 `undefined`. 화면 언어가 ko 여도 일본어 질문 말풍선이
 * 글자 단위 줄바꿈과 줄머리 금칙(`:lang(ja)`·`:lang(zh)`)을 받게 한다. 가나가 있으면 일본어, 한글이 있으면 해당 없음,
 * 한자만 있으면 화면 언어가 일본어일 때만 일본어, 아니면 중국어로 본다.
 */
export function questionLang(question: string, locale: AppLocale): "ja" | "zh" | undefined {
  if (/[\u3040-\u30ff\u31f0-\u31ff]/.test(question)) return "ja";
  if (/[\uac00-\ud7a3\u1100-\u11ff\u3130-\u318f]/.test(question)) return undefined;
  if (!/[\u3400-\u9fff]/.test(question)) return undefined;
  return locale === "ja" ? "ja" : "zh";
}
