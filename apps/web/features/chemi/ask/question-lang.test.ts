import { describe, expect, it } from "vitest";
import { questionLang } from "./question-lang";

describe("questionLang", () => {
  it("가나가 있으면 일본어", () => {
    expect(questionLang("最近、仕事がうまくいかない気がします", "ko")).toBe("ja");
  });
  it("한자만 있으면 화면 언어가 일본어일 때만 일본어, 아니면 중국어", () => {
    expect(questionLang("最近工作不顺利", "ko")).toBe("zh");
    expect(questionLang("最近工作不顺利", "zh-Hans")).toBe("zh");
    expect(questionLang("今日運勢", "ja")).toBe("ja");
  });
  it("한글이 있으면 한자가 섞여도 해당 없음", () => {
    expect(questionLang("요즘 運勢가 어때?", "ko")).toBeUndefined();
  });
  it("영어·숫자·빈 글은 해당 없음", () => {
    expect(questionLang("How will my week go?", "en")).toBeUndefined();
    expect(questionLang("", "ko")).toBeUndefined();
  });
});
