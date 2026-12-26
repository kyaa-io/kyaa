import { describe, expect, it } from "vitest";
import { suggestProofKind } from "./proof-type-hint";

describe("suggestProofKind", () => {
  it("points a passport share link to the share proof whatever kind was chosen", () => {
    expect(suggestProofKind("membership", "패스포트 만들었어요 https://kyaa.io/s/AbC123xyz?locale=ko")).toBe("share");
    expect(suggestProofKind("sns_post", "kyaa.io/s/AbC123xyz")).toBe("share");
  });
  it("points payment words in an SNS post proof to a payment kind and SNS words in a payment kind to the SNS post", () => {
    expect(suggestProofKind("sns_post", "멤버십 가입 화면이에요")).toBe("membership");
    expect(suggestProofKind("sns_post", "주문번호 12345 결제 완료")).toBe("purchase");
    expect(suggestProofKind("purchase", "인스타 게시물 올렸어요")).toBe("sns_post");
  });
  it("stays silent when the text fits the choice or says nothing", () => {
    expect(suggestProofKind("membership", "멤버십 가입했어요")).toBeNull();
    expect(suggestProofKind("sns_post", "최애 사랑해요 #kyaa")).toBeNull();
    expect(suggestProofKind("membership", "")).toBeNull();
    expect(suggestProofKind("membership", null)).toBeNull();
    expect(suggestProofKind("receipt", "인스타 이벤트 영수증")).toBeNull();
  });
});
