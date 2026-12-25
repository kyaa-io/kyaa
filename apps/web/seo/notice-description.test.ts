import { describe, expect, it } from "vitest";
import { noticeDescription } from "./notice-description";

const paragraph = (...parts: string[]) => ({ type: "paragraph", content: parts.map((text) => ({ type: "text", text })) });

describe("noticeDescription", () => {
  it("takes the first paragraph as written, skipping headings and images", () => {
    const body = { content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "제목" }] }, { type: "image", attrs: {} }, paragraph("첫 문단 ", "입니다."), paragraph("둘째")] };
    expect(noticeDescription(body, "공지 제목")).toBe("첫 문단 입니다.");
  });
  it("finds a paragraph inside a list", () => {
    const body = { content: [{ type: "bulletList", content: [{ type: "listItem", content: [paragraph("목록 안 문장")] }] }] };
    expect(noticeDescription(body, "t")).toBe("목록 안 문장");
  });
  it("only cuts the length, with an ellipsis", () => {
    const text = "가".repeat(300);
    const result = noticeDescription({ content: [paragraph(text)] }, "t");
    expect(result).toBe(`${"가".repeat(139)}…`);
  });
  it("gives null when there is no paragraph text or it only repeats the title", () => {
    expect(noticeDescription({ content: [{ type: "image", attrs: {} }] }, "t")).toBeNull();
    expect(noticeDescription({ content: [paragraph("  ")] }, "t")).toBeNull();
    expect(noticeDescription({ content: [paragraph("공지 제목")] }, "공지 제목")).toBeNull();
  });
});
