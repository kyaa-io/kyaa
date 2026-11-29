import { describe, expect, it } from "vitest";
import { formatMileage } from "@/i18n/format-mileage";
import { APP_LOCALES } from "@/i18n/locales";
import { goodsMileageBalance } from "@/features/groups/goods-menu-copy";
import { rewardedExchangeCopy, rewardedStopMessage, type RewardedStopKind } from "@/features/group-wallet/ui/rewarded-copy";
import { dukjilMileageText, dukjilText } from "./dukjil-copy";

const POINT_WORDS = /포인트|ポイント|积分|點數|puntos|\bpoin\b|điểm|แต้ม|pontos|\bpoints?\b|баллы|\d\s?P(?![A-Za-z])/i;
const KINDS: RewardedStopKind[] = ["incomplete", "unavailable", "unsupported", "unconfigured", "failed", "dailyLimit", "rateLimited", "sessionExpired"];

describe("DOC-1pam0-MILEAGE-WORDING 덕질·교환·굿즈 문구", () => {
  it("출석 버튼 금액은 공통 마일리지 표기로 바뀌고 켜지 않은 환경은 그대로다", () => {
    expect(dukjilText("ko", "dukjilClaim", ["1,000"])).toBe("오늘 출석하고 1,000P·스탬프 받기");
    expect(dukjilMileageText("ko", "dukjilClaim", ["1,000"])).toBe(`오늘 출석하고 ${formatMileage(1000, "ko")}·스탬프 받기`);
    for (const locale of APP_LOCALES) {
      expect(dukjilMileageText(locale, "dukjilClaim", ["5"]), locale).not.toMatch(/\d\s?P(?![A-Za-z])/);
      expect(dukjilMileageText(locale, "dukjilClaim", ["5"]), locale).toContain(formatMileage(5, locale));
      expect(dukjilMileageText(locale, "dukjilCapReached"), locale).not.toMatch(POINT_WORDS);
    }
  });

  it("광고 교환 중단 문구에 포인트 낱말이 남지 않는다(13개 언어)", () => {
    for (const locale of APP_LOCALES) {
      for (const kind of KINDS) {
        for (const done of [0, 2]) expect(rewardedStopMessage(locale, kind, done, true), `${locale} ${kind} ${done}`).not.toMatch(POINT_WORDS);
      }
      for (const text of Object.values(rewardedExchangeCopy(locale, true))) expect(text, locale).not.toMatch(POINT_WORDS);
    }
    expect(rewardedStopMessage("ko", "incomplete", 0)).toContain("포인트는 차감되지 않았어요");
    expect(rewardedStopMessage("ko", "incomplete", 0, true)).toContain("마일리지는 차감되지 않았어요");
  });

  it("굿즈 머리는 영어 단위 Miles 없이 현지 낱말과 숫자만 쓴다", () => {
    for (const locale of APP_LOCALES) expect(goodsMileageBalance(locale, 56), locale).not.toMatch(/56\s*Miles/);
    expect(goodsMileageBalance("ko", 56)).toBe("마일리지: 56");
  });
});
