import { describe, expect, it } from "vitest";
import { findHangulLeaks } from "../e2e/hangul-screen/scan.mjs";

const leaks = (html: string) => { document.body.innerHTML = html; return findHangulLeaks().map((leak) => `${leak.kind}:${leak.text}`); };

describe("화면 한글 찾기", () => {
  it("글자와 낭독기 속성의 한글을 찾는다", () => {
    expect(leaks("<p>가짜 위반</p>")).toEqual(["text:가짜 위반"]);
    expect(leaks('<button aria-label="닫기">x</button><img alt="사진">')).toEqual(["aria-label:닫기", "alt:사진"]);
  });

  it("원문은 표식이나 번역 버튼이 함께 있을 때만 넘어간다", () => {
    expect(leaks("<p data-original-content>원문 제목</p>")).toEqual(["original-without-mark:원문 제목"]);
    expect(leaks("<li data-original-scope><span data-original-content>원문 제목</span><span data-original-mark>Original</span></li>")).toEqual([]);
    expect(leaks("<div data-original-scope><button data-translation-control>Translate</button><p data-original-content>본문</p></div>")).toEqual([]);
    expect(leaks("<h1 data-original-content>제목</h1><span data-original-mark>Original</span>")).toEqual([]);
    expect(leaks("<li data-original-scope><span data-original-content>제목</span><span data-original-mark></span></li>")).toEqual(["original-without-mark:제목"]);
    expect(leaks('<li data-original-scope><a aria-label="원문 제목"><span data-original-content>원문 제목</span></a><span data-original-mark>Original</span></li>')).toEqual([]);
  });

  it("일부러 한글로 적는 자리는 이유가 있어야 넘어간다", () => {
    expect(leaks('<div data-hangul-ok="legal-business-info">주식회사 셀리랩</div>')).toEqual([]);
    expect(leaks('<div data-hangul-ok="">주식회사 셀리랩</div>')).toEqual(["text:주식회사 셀리랩"]);
    expect(leaks("<div hidden>숨은 글</div><script>const a = '값'</script>")).toEqual([]);
  });
});
