import type { FanLocale } from "./fan-shell/fan-app-shell";
import { PREVIOUS_EXTRA_PLAY, previousExtraPlayTermsApply } from "@/features/chemi/domain/extra-play-terms";
import { legalDate, termsRevision, type LegalDocumentContent } from "./legal-content";

export type CommerceDocumentId = "pricing" | "refund";

/**
 * 요금 안내·환불 정책. 한국 소비자법을 따르는 문서라 ko 원문과 en만 둔다.
 * 그 밖의 언어에서는 en 문서를 en 언어 표시로 보인다(화면 틀·라벨은 언어별 번역 그대로).
 * 요금 안내는 2026-11-23 케미 운영 오픈 기준: 현금 결제 없음, 마일리지 값은 DB `chemi_extra_play_price(used, 날짜)`·`chemi_date_reading_price()`와 같아야 한다(legal-pages.test.tsx가 migration과 대조한다).
 * 게임 추가 판 줄은 이용약관 개정 시행일 전에는 이전 약관 값(`previousExtraPlayRow`)이고, 시행일부터는 `commerceDocuments` 에 적은 `chemi_game_price` 사다리다.
 * 게임의 하루 무료 판은 DB `fan_tier_daily_limits(tier)`의 free_games 와 같아야 한다(legal-pages.test.tsx가 migration과 대조한다).
 * 새해 달별 풀이 줄은 DB `chemi_newyear_months`(하루 3달 무료, 이후 `chemi_game_price`)와 공개 기간 `features/chemi/domain/newyear-season.ts` 를 따른다.
 * 환불 정책은 유료 결제 상품이 없는 동안의 안내다(2026-11-23). 결제를 열 때 환불·청약철회 기준을 다시 쓴다.
 */
const mileageHead = {
  ko: ["항목", "마일리지", "이용 기준"],
  en: ["Item", "Miles", "Conditions"],
} as const;

export const commerceDocuments: Record<CommerceDocumentId, Record<"ko" | "en", LegalDocumentContent>> = {
  pricing: {
    ko: {
      metadataTitle: "요금 안내 | kyaa",
      metadataDescription: "kyaa 케미 탭에서 마일리지로 여는 항목과 마일리지 값",
      title: "요금 안내",
      description: "케미 탭에는 현금 결제가 없습니다. 아래 항목만 kyaa 마일리지로 열고, 나머지 케미 콘텐츠는 무료입니다.",
      effectiveDate: "시행일: 2026년 11월 23일",
      sections: [
        {
          heading: "1. 마일리지로 여는 항목",
          table: {
            head: mileageHead.ko,
            rows: [
              ["게임 추가 판 1판(짝 맞추기·최애 런)", "10 → 30 → 50 → 100\u00a0마일리지", "게임마다 그날의 무료 판을 다 쓴 뒤 적용. 하루 무료 판은 가진 패스포트 중 가장 높은 팬 등급을 따름: 브론즈 3판(패스포트가 없어도 3판), 실버 4판, 골드 5판, 플래티넘 6판, 다이아몬드 7판. 네 번째 추가 판부터 매번 100 마일리지, 횟수 제한 없음"],
              ["오늘의 운세 다른 날짜 1개", "10 마일리지", "같은 최애로 연 날짜는 다시 봐도 마일리지를 쓰지 않음"],
              ["새해 운세 달별 풀이 1달", "10 → 30 → 50 → 100\u00a0마일리지", "2026년 12월 26일~2027년 2월 7일(한국 시간)에 이용. 하루 무료 3달을 연 뒤 적용. 그날 마일리지로 여는 네 번째 달부터는 매번 100 마일리지이며, 한국 시간 자정이 지나면 무료 3달부터 다시 셈. 이 기간에 이미 연 달은 다시 봐도 마일리지를 쓰지 않음"],
            ],
          },
          paragraphs: ["화면에 표시된 마일리지만 차감합니다. 게임 판이나 운세가 열린 뒤에만 차감하고, 열리지 않으면 차감하지 않습니다."],
        },
        {
          heading: "2. 결제와 마일리지",
          items: [
            "현금·카드·간편결제로 사는 상품은 없습니다. 마일리지를 돈으로 충전하거나 살 수도 없습니다.",
            "마일리지는 현금으로 바꾸거나 다른 회원에게 넘길 수 없습니다.",
            "마일리지를 받고 쓰는 기준은 이용약관 5조(마일리지)를 따릅니다.",
            "유료 결제를 열 때는 가격과 결제 방법을 이 페이지에 먼저 알립니다.",
          ],
        },
      ],
    },
    en: {
      metadataTitle: "Pricing | kyaa",
      metadataDescription: "Items in the kyaa Chemi tab that you open with miles, and how many miles each one takes",
      title: "Pricing",
      description: "There are no cash payments in the Chemi tab. Only the items below are opened with kyaa miles; all other Chemi content is free.",
      effectiveDate: "Effective date: November 23, 2026",
      sections: [
        {
          heading: "1. Items opened with miles",
          table: {
            head: mileageHead.en,
            rows: [
              ["Extra game play, 1 play (Match pairs, Favorite Run)", "10 → 30 → 50 → 100\u00a0miles", "Applies after that day's free plays for the game are used. Free plays per game each day follow the highest fan tier among your passports: Bronze 3 (also 3 without a passport), Silver 4, Gold 5, Platinum 6, Diamond 7. From the fourth extra play, each costs 100 miles with no daily limit."],
              ["Daily fortune for another date, 1 date", "10 miles", "Dates you've already opened with the same favorite can be viewed again without using miles"],
              ["New Year fortune monthly reading, 1 month", "10 → 30 → 50 → 100\u00a0miles", "Available December 26, 2026 to February 7, 2027 (Korea time). Miles apply after you open three free months in a day. From the fourth month you open with miles on the same day, each costs 100 miles. After midnight Korea time, the count starts again with three free months. During this period, months you've already opened can be viewed again without using miles."],
            ],
          },
          paragraphs: ["Only the miles shown on screen are deducted. Miles are deducted only after the game play or fortune opens. If it does not open, no miles are deducted."],
        },
        {
          heading: "2. Payments and miles",
          items: [
            "Nothing is sold for cash, card or easy-pay. Miles cannot be topped up or bought with money.",
            "Miles cannot be exchanged for cash or transferred to another member.",
            "Earning and using miles is governed by Section 5 (Miles) of the Terms of Use.",
            "Before paid purchases open, we will post their prices and payment methods on this page first.",
          ],
        },
      ],
    },
  },
  refund: {
    ko: {
      metadataTitle: "환불 정책 | kyaa",
      metadataDescription: "kyaa 환불 정책",
      title: "환불 정책",
      description: "현재 kyaa에는 유료 결제 상품이 없습니다.",
      effectiveDate: "시행일: 2026년 11월 23일",
      sections: [
        {
          heading: "1. 환불 대상",
          paragraphs: ["현금·카드·간편결제로 사는 상품이 없어 환불할 결제가 없습니다. 케미 탭에서 마일리지를 쓰는 기준은 요금 안내와 이용약관 5조(마일리지)를 따릅니다."],
        },
        {
          heading: "2. 유료 결제를 열 때",
          paragraphs: ["유료 결제를 열 때는 환불과 청약철회 기준을 이 페이지에 먼저 알립니다."],
        },
        {
          heading: "3. 문의처",
          contact: {
            before: "문의는 kyaa 고객 문의 또는 ",
            email: "support@kyaa.io",
            after: "로 보내 주세요.",
          },
        },
      ],
    },
    en: {
      metadataTitle: "Refund Policy | kyaa",
      metadataDescription: "kyaa refund policy",
      title: "Refund Policy",
      description: "kyaa currently has no paid products.",
      effectiveDate: "Effective date: November 23, 2026",
      sections: [
        {
          heading: "1. What can be refunded",
          paragraphs: ["Nothing is sold for cash, card or easy-pay, so there are no payments to refund. Using miles in the Chemi tab is governed by the Pricing page and Section 5 (Miles) of the Terms of Use."],
        },
        {
          heading: "2. When paid purchases open",
          paragraphs: ["Before paid purchases open, we will post the refund and withdrawal rules on this page first."],
        },
        {
          heading: "3. Contact",
          contact: {
            before: "For questions, use kyaa customer support or email ",
            email: "support@kyaa.io",
            after: ".",
          },
        },
      ],
    },
  },
};

/** 이전 약관 기간의 게임 추가 판 줄. 무료 판 설명은 지금 문서의 등급 문장을 그대로 쓴다. */
function previousExtraPlayRow(language: "ko" | "en", [item, price, conditions]: readonly string[]): string[] {
  const date = legalDate(termsRevision.effectiveDate, language);
  const { mileage, perDay } = PREVIOUS_EXTRA_PLAY;
  const freePlays = conditions!.slice(conditions!.indexOf(language === "ko" ? "하루 무료 판은" : "Free plays per game"),
    conditions!.indexOf(language === "ko" ? " 네 번째 추가 판부터" : " From the fourth extra play"));
  return language === "ko"
    ? [item!, `${mileage}\u00a0마일리지`, `게임마다 그날의 무료 판을 다 쓴 뒤 하루 ${perDay}판까지 적용. ${date}(한국 시간)부터는 ${price}이고, 네 번째 추가 판부터 매번 100\u00a0마일리지이며 횟수 제한 없음. ${freePlays}`.replace(/\.$/, "")]
    : [item!, `${mileage}\u00a0miles`, `Applies after that day's free plays for the game are used, up to ${perDay} extra plays per game per day. From ${date} (Korea time): ${price}, each play from the fourth extra play costs 100\u00a0miles, with no daily limit. ${freePlays}`];
}

function datedDocument(id: CommerceDocumentId, language: "ko" | "en", now: Date): LegalDocumentContent {
  const document = commerceDocuments[id][language];
  if (id !== "pricing" || !previousExtraPlayTermsApply(now)) return document;
  const [miles, ...rest] = document.sections;
  const [extraPlay, ...rows] = miles!.table!.rows;
  return { ...document, sections: [{ ...miles!, table: { ...miles!.table!, rows: [previousExtraPlayRow(language, extraPlay!), ...rows] } }, ...rest] };
}

/** ko는 원문, 나머지 언어는 en 문서(언어 표시 en)를 쓴다. */
export function commerceDocument(id: CommerceDocumentId, locale: FanLocale, now: Date = new Date()): LegalDocumentContent {
  if (locale === "ko") return datedDocument(id, "ko", now);
  const document = datedDocument(id, "en", now);
  return locale === "en" ? document : { ...document, lang: "en" };
}
