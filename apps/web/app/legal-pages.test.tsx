import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { APP_LOCALES } from "@/i18n/locales";
import { legalDate, legalDocument, legalDocuments, resolveLegalLocale, termsRevision, type LegalDocumentContent } from "@/components/legal-content";
import { previousTerms } from "@/components/legal-terms-archive";
import { season } from "@/features/chemi/domain/newyear-season";
import { PREVIOUS_EXTRA_PLAY, previousExtraPlayTermsApply } from "@/features/chemi/domain/extra-play-terms";
import { messages as legalCatalog } from "@/i18n/catalogs/components__legal-content";
import sourceMessages from "@/i18n/source-messages.json";
import { fanTierName, type FanStage } from "@/features/rewards/domain/fan-stage";
import PrivacyPage, { generateMetadata as generatePrivacyMetadata } from "./privacy/page";
import PricingPage, { generateMetadata as generatePricingMetadata } from "./pricing/page";
import RefundPage, { generateMetadata as generateRefundMetadata } from "./refund/page";
import { commerceDocument, commerceDocuments } from "@/components/legal-commerce-content";
import ChemiGuidePage from "./guide/chemi/page";
import TermsPage, { generateMetadata as generateTermsMetadata } from "./terms/page";
import PreviousTermsPage, { generateMetadata as generatePreviousTermsMetadata } from "./terms/2026-11-23/page";

const searchParams = (locale?: string) => Promise.resolve({ locale });

vi.mock("@/server/rewards/fan-tier-policy", () => ({ readFanTierPolicy: async () => null }));
afterEach(() => { vi.useRealTimers(); });
/** 화면 요금 안내는 보는 날을 따른다: 시험은 날짜를 고정한다. */
const at = (instant: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(instant)); };
const BEFORE_REVISION = "2026-12-31T23:59:59+09:00";
const FROM_REVISION = "2027-01-01T00:00:00+09:00";

/** 번호 순으로 마지막에 함수를 정의한 migration에서 값을 읽는다. */
function latestSqlValues(name: string, values: RegExp) {
  const root = join(__dirname, "../../../supabase/migrations");
  const definition = new RegExp(`create (?:or replace )?function public\\.${name}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$`, "i");
  const body = readdirSync(root).sort()
    .map(file => definition.exec(readFileSync(join(root, file), "utf8"))?.[1])
    .filter(Boolean).at(-1);
  return values.exec(body ?? "")?.slice(1) ?? [];
}

describe("public legal pages", () => {
  it("publishes the Korean privacy policy with the confirmed operator and contact", async () => {
    render(await PrivacyPage({ searchParams: searchParams("ko") }));

    expect(screen.getByRole("heading", { level: 1, name: "개인정보처리방침" })).toBeInTheDocument();
    expect(screen.getByText("시행일: 2026년 11월 26일")).toBeInTheDocument();
    expect(screen.getAllByText(/Sallylab Inc\./).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "support@kyaa.io" })).toHaveAttribute("href", "mailto:support@kyaa.io");
    expect(screen.getByText(/Google 및 Privy 인증 식별자/)).toBeInTheDocument();
    expect(screen.getByText(/실물 혜택 배송 또는 현장 수령을 위한 이름·연락처/)).toBeInTheDocument();
    expect(screen.getByText(/배송 또는 현장 수령 완료 후 30일/)).toBeInTheDocument();
    expect(screen.getByText(/선택 사항: 카카오 알림톡 수신을 직접 등록한 경우/)).toBeInTheDocument();
    expect(screen.getByText(/Kakao의 phone_number 권한/)).toBeInTheDocument();
    expect(screen.getByText(/수탁자: 솔라피 주식회사\(SOLAPI\)/)).toBeInTheDocument();
    expect(screen.getByText(/메시지 발송 이력을 발송일로부터 1년간 보관/)).toBeInTheDocument();
    expect(screen.getByText(/원본 전화번호와 완료되지 않은 등록 정보를 삭제/)).toBeInTheDocument();
    expect(screen.getByText(/이벤트·혜택 안내\(광고성 정보\) 이메일 수신에 동의한 경우/)).toBeInTheDocument();
    expect(screen.getByText(/래플·이벤트·혜택 안내\(광고성 정보\)를 이메일로 발송/)).toBeInTheDocument();
    expect(screen.getByText(/동의를 철회하면 해당 이메일 발송을 중단합니다/)).toBeInTheDocument();
    expect(screen.getByText(/설정 > 알림에서 언제든 끄거나 다시 켤 수 있습니다/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "언어 선택, 현재 한국어" })).toHaveValue("ko");
    expect(screen.getByRole("link", { name: "홈으로 돌아가기" })).toHaveAttribute("href", "/?locale=ko");
  });

  it("publishes the English privacy policy and keeps the English shell", async () => {
    const { container } = render(await PrivacyPage({ searchParams: searchParams("en") }));

    expect(screen.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByText("Effective date: November 26, 2026")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "1. Personal Information We Process" })).toBeInTheDocument();
    expect(screen.getByText(/Google and Privy authentication identifiers/)).toBeInTheDocument();
    expect(screen.getByText(/Name and phone number for physical reward delivery/)).toBeInTheDocument();
    expect(screen.getByText(/30 days after shipping or on-site pickup is completed/)).toBeInTheDocument();
    expect(screen.getByText(/Optional: when you register for Kakao service notifications/)).toBeInTheDocument();
    expect(screen.getByText(/Kakao's phone_number permission/)).toBeInTheDocument();
    expect(screen.getByText(/Processor: 솔라피 주식회사 \(SOLAPI\)/)).toBeInTheDocument();
    expect(screen.getByText(/for one year from the delivery date/)).toBeInTheDocument();
    expect(screen.getByText(/delete the original phone number from kyaa systems and any incomplete registration information/)).toBeInTheDocument();
    expect(screen.getByText(/when you consent to receive event and offer announcement \(advertising\) emails/)).toBeInTheDocument();
    expect(screen.getByText(/sending raffle, event, and offer announcements \(advertising\) by email/)).toBeInTheDocument();
    expect(screen.getByText(/stop sending them when you withdraw it/)).toBeInTheDocument();
    expect(screen.getByText(/turn it off or on again at any time in Settings > Notifications/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Choose language, currently English" })).toHaveValue("en");
    expect(screen.getByRole("link", { name: "Return home" })).toHaveAttribute("href", "/?locale=en");
    expect(container.querySelector("[data-fan-surface]")).toHaveAttribute("lang", "en");
    expect(screen.getByRole("link", { name: "Skip to content" })).toBeInTheDocument();
  });

  it("publishes the terms in both languages with Korean governing law", async () => {
    const { unmount } = render(await TermsPage({ searchParams: searchParams("ko") }));
    expect(screen.getByRole("heading", { level: 1, name: "이용약관" })).toBeInTheDocument();
    expect(screen.getByText("공지일: 2026년 12월 2일 · 시행일: 2027년 1월 1일")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "이전 약관 보기 (2026년 11월 23일 시행)" })).toHaveAttribute("href", "/terms/2026-11-23?locale=ko");
    expect(screen.getByText(/대한민국 법률에 따라 해석됩니다/)).toBeInTheDocument();
    unmount();

    render(await TermsPage({ searchParams: searchParams("en") }));
    expect(screen.getByRole("heading", { level: 1, name: "Terms of Use" })).toBeInTheDocument();
    expect(screen.getByText("Notice date: December 2, 2026 · Effective date: January 1, 2027")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the previous Terms (effective November 23, 2026)" })).toHaveAttribute("href", "/terms/2026-11-23?locale=en");
    expect(screen.getByText(/governed by and construed in accordance with the laws of the Republic of Korea/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Choose language, currently English" })).toHaveValue("en");
  });

  it("falls back to Korean for missing and unsupported locales", async () => {
    expect(resolveLegalLocale(undefined)).toBe("ko");
    expect(resolveLegalLocale("de")).toBe("ko");

    render(await TermsPage({ searchParams: searchParams("de") }));
    expect(screen.getByRole("heading", { level: 1, name: "이용약관" })).toBeInTheDocument();
  });

  it("shows the English privacy policy under the Japanese shell until the 2026-11-23 revision is translated", async () => {
    const { container } = render(await PrivacyPage({ searchParams: searchParams("ja") }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Privacy Policy");
    expect(container.querySelector("article")).toHaveAttribute("lang", "en");
  });

  it("localizes legal metadata", async () => {
    await expect(generatePrivacyMetadata({ searchParams: searchParams("en") })).resolves.toMatchObject({
      title: "Privacy Policy | kyaa",
      description: "kyaa Privacy Policy",
    });
    await expect(generateTermsMetadata({ searchParams: searchParams("ko") })).resolves.toMatchObject({
      title: "이용약관 | kyaa",
      description: "kyaa 서비스 이용약관",
    });
  });

  it("keeps Korean and English section contracts aligned", () => {
    expect(legalDocuments.privacy.ko.sections).toHaveLength(legalDocuments.privacy.en.sections.length);
    expect(legalDocuments.terms.ko.sections).toHaveLength(legalDocuments.terms.en.sections.length);
    expect(legalDocuments.privacy.en.sections).toHaveLength(8);
    expect(legalDocuments.terms.en.sections).toHaveLength(10);
    const shape = (document: LegalDocumentContent) => document.sections.map(section => [section.heading.split(".")[0], section.paragraphs?.length, section.items?.length]);
    for (const locale of APP_LOCALES) expect(shape(legalDocument("terms", locale)), locale).toEqual(shape(legalDocuments.terms.en));
  });

  // 11/23 개정은 ko·en 만 고쳐 번역이 옛 글로 남았다. 약관 원문을 고치면 번역 원문(source-messages)도 같이 바뀌어야 한다.
  it("translates the current English terms in every translated locale, not an earlier wording", () => {
    const catalog = legalCatalog as Record<string, Record<string, string>>;
    const sources = sourceMessages as Record<string, { en: string }>;
    const strings = (document: LegalDocumentContent) => [document.title, document.description,
      ...document.sections.flatMap(section => [section.heading, ...(section.paragraphs ?? []), ...(section.items ?? []), ...(section.contact ? [section.contact.before] : [])])];
    const english = strings(legalDocuments.terms.en);
    const japanese = strings(legalDocuments.terms.ja);
    japanese.forEach((text, index) => {
      const key = Object.keys(catalog).find(name => catalog[name]!.ja === text);
      expect(key, text).toBeDefined();
      if (!key!.startsWith("communitySafety")) expect(sources[key!]?.en, key).toBe(english[index]);
    });
  });

  it("preserves English locale in reciprocal legal navigation", async () => {
    render(await TermsPage({ searchParams: searchParams("en") }));

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Open Privacy Policy" })).toHaveAttribute("href", "/privacy?locale=en");
    expect(within(footer).getByRole("link", { name: "Open Terms of Use" })).toHaveAttribute("href", "/terms?locale=en");
  });
  it("publishes the moderation policy and 24-hour response commitment in every locale", () => {
    for (const locale of APP_LOCALES) {
      const policy = legalDocument("terms", locale).sections[5].paragraphs;
      expect(policy).toHaveLength(2);
      expect(policy?.[1]).toContain("24");
      expect(policy?.every(text => text.trim().length > 0)).toBe(true);
    }
    expect(legalDocuments.terms.ko.sections[5].paragraphs?.[0]).toContain("허용하지 않습니다");
    expect(legalDocuments.terms.en.sections[5].paragraphs?.[0]).toContain("zero tolerance");
  });

  it("publishes the revised mileage article and keeps the Chemi privacy lines", () => {
    const miles = legalDocuments.terms.ko.sections[4]!;
    expect(miles.heading).toBe("5. 마일리지");
    expect(miles.items?.join(" ")).toContain("현금으로 바꾸거나 다른 회원에게 넘길 수 없습니다");
    expect(miles.items?.join(" ")).toContain("횟수 제한은 없습니다");
    expect(miles.items).toContain("화면에 표시된 마일리지만 차감합니다. 게임 판이나 운세가 열린 뒤에만 차감하고, 열리지 않으면 차감하지 않습니다.");
    expect(miles.items?.join(" ")).not.toMatch(/하루 3판까지|돌려줍니다/);
    for (const locale of ["ko", "en"] as const) {
      expect(JSON.stringify(legalDocuments.terms[locale])).not.toMatch(/포인트|\bpoints?\b|\d+P\b/i);
      expect(JSON.stringify(commerceDocuments.pricing[locale])).not.toMatch(/포인트|\bpoints?\b|\d+P\b/i);
      expect(JSON.stringify(commerceDocuments.refund[locale])).not.toMatch(/포인트|\bpoints?\b|\d+P\b/i);
    }
    const privacy = legalDocuments.privacy.ko.sections;
    expect(privacy[0]!.items?.join(" ")).toContain("생년월일");
    expect(privacy[0]!.items?.join(" ")).toContain("상대의 정보는 회원이 그 사람의 동의를 받은 뒤 입력해야 합니다");
    expect(legalDocuments.privacy.en.sections[0]!.items?.join(" ")).toContain("You must have that person's consent");
    expect(privacy[1]!.items?.join(" ")).toContain("로그인하지 않은 사람도 볼 수 있습니다");
    expect(privacy[2]!.paragraphs?.join(" ")).toContain("만 14세 미만으로 확인되는 생년월일은 저장하지 않습니다");
  });

  it("states in the terms the same miles, free plays and New Year window as the database in every locale", () => {
    const ladder = latestSqlValues("chemi_game_price", /when 0 then (\d+)\s+when 1 then (\d+)\s+when 2 then (\d+)\s+else (\d+)/);
    const [fortune] = latestSqlValues("chemi_date_reading_price", /select (\d+)/);
    const [reading] = latestSqlValues("chemi_claim_pending_points", /'fan_point',(\d+),'chemi_reward'/);
    const [freeMonths] = latestSqlValues("chemi_newyear_months", /greatest\((\d+) - free_used/);
    const limits = latestSqlValues("fan_tier_daily_limits", /([\s\S]*)/)[0] ?? "";
    const games = [...limits.matchAll(/\('(\w+)',(\d+),\d+,\d+\)/g)].map(match => [match[1] as FanStage["tier"], match[2]!] as const);
    expect([ladder.length, fortune, reading, freeMonths, games.length]).toEqual([4, "10", "3", "3", 5]);
    // 공개 기간의 마지막 날은 닫는 시각(한국 시간 자정) 하루 전이다.
    expect([season.opens.slice(0, 10), season.closes.slice(0, 10)]).toEqual(["2026-12-26", "2027-02-08"]);

    const pricingRows = commerceDocuments.pricing.ko.sections[0]!.table!.rows;
    expect(legalDocuments.terms.ko.sections[4]!.items![1]).toContain(pricingRows[0]![1]);

    const number = (value: string) => new RegExp(`(?<![\\d.,])${value}(?![\\d])`);
    for (const locale of APP_LOCALES) {
      const [earn, extraPlay, freePlays, fortuneDate, newYear] = legalDocument("terms", locale).sections[4]!.items!;
      expect(earn, locale).toMatch(number(reading!));
      expect(extraPlay, locale).toContain(`${ladder.join(" → ")}\u00a0`);
      expect(extraPlay, locale).toMatch(number(ladder[3]!));
      // 몽골어 약관 본문은 법무 검수 전이라 영어 그대로이므로 등급 이름도 영어로 맞춘다(I18N-MN-GAPS-1226).
      for (const [tier, count] of games) {
        expect(freePlays, `${locale} ${tier}`).toMatch(new RegExp(`${locale === "mn" ? tier : fanTierName(locale, tier)}\\D{0,4}${count}(?!\\d)`));
      }
      expect(fortuneDate, locale).toMatch(number(fortune!));
      expect(newYear, locale).toContain(`${ladder.join(" → ")}\u00a0`);
      for (const value of ["2026", "26", "2027", "7", freeMonths!]) {
        if (value === freeMonths && ["ko", "en"].includes(locale)) continue;
        expect(newYear, `${locale} ${value}`).toContain(value);
      }
    }
    expect(legalDocuments.terms.ko.sections[4]!.items![4]).toContain("2026년 12월 26일~2027년 2월 7일");
    expect(legalDocuments.terms.ko.sections[4]!.items![4]).toContain(`하루 ${freeMonths}달은 무료`);
    expect(legalDocuments.terms.en.sections[4]!.items![4]).toContain("December 26, 2026 to February 7, 2027");
    expect(legalDocuments.terms.en.sections[4]!.items![4]).toContain("three months free each day");
  });

  // 게임 추가 판 2·3번째 값이 올라 이용자에게 불리한 개정이다: 공지 뒤 30일 이상 지나 시행한다.
  it("gives the disadvantageous revision at least 30 days of notice", () => {
    const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
    expect(days(termsRevision.noticeDate, termsRevision.effectiveDate)).toBeGreaterThanOrEqual(30);
    expect(days(termsRevision.previousEffectiveDate, termsRevision.noticeDate)).toBeGreaterThan(0);
  });

  it("shows the translated revised terms and a link to the previous ones in every locale", async () => {
    for (const locale of APP_LOCALES) {
      const document = legalDocument("terms", locale);
      expect(document.versionLink?.href, locale).toBe(`/terms/2026-11-23?locale=${locale}`);
      expect(document.lang, locale).toBe(locale === "mn" ? "en" : undefined);
    }
    expect(legalDate("2027-01-01", "fr")).toBe("1er janvier 2027");
    const { container } = render(await TermsPage({ searchParams: searchParams("ja") }));
    expect(screen.getByRole("heading", { level: 1, name: "利用規約" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "5. マイル" })).toBeInTheDocument();
    expect(screen.getByText("告知日：2026年12月2日 · 施行日：2027年1月1日")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "以前の利用規約を見る（2026年11月23日施行）" })).toBeInTheDocument();
    expect(container.querySelector("article")).not.toHaveAttribute("lang");
  });

  it("keeps the 2026-11-23 terms as published, with a link back to the revised ones", async () => {
    const { unmount } = render(await PreviousTermsPage({ searchParams: searchParams("ko") }));
    expect(screen.getByText("시행일: 2026년 11월 23일")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "5. 포인트" })).toBeInTheDocument();
    expect(screen.getByText(/한 판 20P, 게임마다 하루 무료 판을 다 한 뒤 하루 3판까지/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "개정 약관 보기 (2027년 1월 1일 시행)" })).toHaveAttribute("href", "/terms?locale=ko");
    expect(previousTerms.ko.sections).toHaveLength(previousTerms.en.sections.length);
    unmount();

    const { container } = render(await PreviousTermsPage({ searchParams: searchParams("ja") }));
    expect(screen.getByRole("heading", { level: 1, name: "Terms of Use" })).toBeInTheDocument();
    expect(screen.getByText("Effective date: November 23, 2026")).toBeInTheDocument();
    expect(container.querySelector("article")).toHaveAttribute("lang", "en");
    await expect(generatePreviousTermsMetadata({ searchParams: searchParams("ko") })).resolves.toMatchObject({ robots: { index: false } });
  });

  it("publishes the Korean pricing page with mileage items and no cash payment", async () => {
    at(FROM_REVISION);
    const { container } = render(await PricingPage({ searchParams: searchParams("ko") }));

    expect(screen.getByRole("heading", { level: 1, name: "요금 안내" })).toBeInTheDocument();
    expect(screen.getByText("시행일: 2026년 11월 23일")).toBeInTheDocument();
    expect(screen.getByText(/케미 탭에는 현금 결제가 없습니다/)).toBeInTheDocument();
    const table = screen.getAllByRole("table")[0]!;
    expect(within(table).getByRole("columnheader", { name: "마일리지" })).toBeInTheDocument();
    expect(within(within(table).getByRole("row", { name: /^게임 추가 판 1판/ })).getByRole("cell", { name: /^10 → 30 → 50 → 100\s마일리지$/ })).toBeInTheDocument();
    expect(within(within(table).getByRole("row", { name: /^오늘의 운세 다른 날짜 1개/ })).getByRole("cell", { name: "10 마일리지" })).toBeInTheDocument();
    const newYear = within(table).getByRole("row", { name: /^새해 운세 달별 풀이 1달/ });
    expect(within(newYear).getByRole("cell", { name: /^10 → 30 → 50 → 100\s마일리지$/ })).toBeInTheDocument();
    expect(newYear).toHaveTextContent("2026년 12월 26일~2027년 2월 7일(한국 시간)");
    expect(newYear).toHaveTextContent("하루 무료 3달을 연 뒤 적용");
    expect(newYear).toHaveTextContent("이 기간에 이미 연 달은 다시 봐도 마일리지를 쓰지 않음");
    expect(container.textContent).not.toMatch(/\d원|토스페이먼츠|출시와 함께|포인트로 유료 상품을 구매할 수 없/);
    expect(screen.getByRole("link", { name: "홈으로 돌아가기" })).toHaveAttribute("href", "/?locale=ko");
    expect(screen.getByRole("combobox", { name: "언어 선택, 현재 한국어" })).toHaveValue("ko");
    expect(within(screen.getByRole("contentinfo")).getByRole("link", { name: "환불 정책 열기" })).toHaveAttribute("href", "/refund?locale=ko");
  });

  it("publishes the Korean refund policy for a service with no paid products", async () => {
    const { container } = render(await RefundPage({ searchParams: searchParams("ko") }));

    expect(screen.getByRole("heading", { level: 1, name: "환불 정책" })).toBeInTheDocument();
    expect(screen.getByText("현재 kyaa에는 유료 결제 상품이 없습니다.")).toBeInTheDocument();
    expect(screen.getByText("시행일: 2026년 11월 23일")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/구매 내역|영업일|168시간/);
    expect(screen.getByRole("link", { name: "support@kyaa.io" })).toHaveAttribute("href", "mailto:support@kyaa.io");
  });

  it("publishes pricing and refund in English and keeps the English shell", async () => {
    at(FROM_REVISION);
    const { container, unmount } = render(await PricingPage({ searchParams: searchParams("en") }));
    expect(screen.getByRole("heading", { level: 1, name: "Pricing" })).toBeInTheDocument();
    expect(screen.getByText("Effective date: November 23, 2026")).toBeInTheDocument();
    expect(screen.getAllByText("10 → 30 → 50 → 100 miles").length).toBeGreaterThan(0);
    const newYear = within(screen.getAllByRole("table")[0]!).getByRole("row", { name: /^New Year fortune monthly reading, 1 month/ });
    expect(within(newYear).getByRole("cell", { name: /^10 → 30 → 50 → 100\smiles$/ })).toBeInTheDocument();
    expect(newYear).toHaveTextContent("December 26, 2026 to February 7, 2027 (Korea time)");
    expect(container.textContent).not.toMatch(/KRW|Toss/);
    expect(screen.getByRole("combobox", { name: "Choose language, currently English" })).toHaveValue("en");
    expect(container.querySelector("[data-fan-surface]")).toHaveAttribute("lang", "en");
    unmount();

    render(await RefundPage({ searchParams: searchParams("en") }));
    expect(screen.getByRole("heading", { level: 1, name: "Refund Policy" })).toBeInTheDocument();
    expect(screen.getByText("kyaa currently has no paid products.")).toBeInTheDocument();
    expect(within(screen.getByRole("contentinfo")).getByRole("link", { name: "Open Pricing" })).toHaveAttribute("href", "/pricing?locale=en");
  });

  it("shows the English commerce documents under the localized shell in other locales", async () => {
    const { container } = render(await RefundPage({ searchParams: searchParams("ja") }));
    expect(screen.getByRole("heading", { level: 1, name: "Refund Policy" })).toBeInTheDocument();
    expect(container.querySelector("article")).toHaveAttribute("lang", "en");
  });

  it("localizes pricing and refund metadata and keeps ko/en sections aligned", async () => {
    await expect(generatePricingMetadata({ searchParams: searchParams("en") })).resolves.toMatchObject({ title: "Pricing | kyaa" });
    await expect(generateRefundMetadata({ searchParams: searchParams("ko") })).resolves.toMatchObject({ title: "환불 정책 | kyaa" });
    for (const id of ["pricing", "refund"] as const) {
      const { ko, en } = commerceDocuments[id];
      expect(ko.sections).toHaveLength(en.sections.length);
      ko.sections.forEach((section, index) => {
        const english = en.sections[index]!;
        expect(Boolean(section.table), `${id}/${index}`).toBe(Boolean(english.table));
        expect(section.table?.rows.length).toBe(english.table?.rows.length);
        expect(section.items?.length).toBe(english.items?.length);
      });
    }
  });

  it("states the daily free plays of each fan tier that the database grants", () => {
    const limits = latestSqlValues("fan_tier_daily_limits", /([\s\S]*)/)[0] ?? "";
    const games = Object.fromEntries([...limits.matchAll(/\('(\w+)',(\d+),\d+,\d+\)/g)].map(match => [match[1], match[2]]));
    expect(Object.keys(games)).toEqual(["Bronze", "Silver", "Gold", "Platinum", "Diamond"]);
    for (const locale of ["ko", "en"] as const) {
      const conditions = commerceDocuments.pricing[locale].sections[0]!.table!.rows[0]![2]!;
      for (const [tier, count] of Object.entries(games)) {
        expect(conditions, `${locale} ${tier}`).toContain(`${fanTierName(locale, tier as FanStage["tier"])} ${count}${locale === "ko" ? "판" : ""}`);
      }
      expect(conditions).not.toMatch(/무료 3판 이후|After three free plays/);
    }
  });

  // 12/31(한국 시간)까지는 이전 약관 값, 1/1 0시부터 새 사다리. 날짜와 값은 DB 함수·보관한 이전 약관과 같아야 한다.
  it("switches the extra play price on the pricing page and the guide at the same moment as the database", async () => {
    const root = join(__dirname, "../../../supabase/migrations");
    const sql = readdirSync(root).sort().map(file => readFileSync(join(root, file), "utf8")).join("\n");
    const limit = [...sql.matchAll(/function public\.chemi_extra_play_limit\(p_day date\)[\s\S]*?p_day < date '([\d-]+)' then (\d+) end/g)].at(-1)!;
    const [previousPrice] = latestSqlValues("chemi_extra_play_price", /chemi_extra_plays_left\(used, p_day\) > 0 then (\d+)/);
    expect([limit[1], limit[2], previousPrice]).toEqual([termsRevision.effectiveDate, String(PREVIOUS_EXTRA_PLAY.perDay), String(PREVIOUS_EXTRA_PLAY.mileage)]);
    expect(previousTerms.ko.sections[4]!.items![1]).toContain(`한 판 ${previousPrice}P, 게임마다 하루 무료 판을 다 한 뒤 하루 ${limit[2]}판까지`);
    expect([previousExtraPlayTermsApply(new Date(BEFORE_REVISION)), previousExtraPlayTermsApply(new Date(FROM_REVISION))]).toEqual([true, false]);

    const row = (locale: "ko" | "en", instant: string) => commerceDocument("pricing", locale, new Date(instant)).sections[0]!.table!.rows;
    const [before, after] = [row("ko", BEFORE_REVISION), row("ko", FROM_REVISION)];
    expect(before[0]![1]).toBe("20\u00a0마일리지");
    expect(before[0]![2]).toContain("하루 3판까지 적용. 2027년 1월 1일(한국 시간)부터는 10 → 30 → 50 → 100\u00a0마일리지");
    expect(after[0]).toEqual(commerceDocuments.pricing.ko.sections[0]!.table!.rows[0]);
    expect(before.slice(1)).toEqual(after.slice(1));
    expect(row("en", BEFORE_REVISION)[0]![1]).toBe("20\u00a0miles");
    expect(row("en", BEFORE_REVISION)[0]![2]).toContain("up to 3 extra plays per game per day. From January 1, 2027 (Korea time): 10 → 30 → 50 → 100\u00a0miles");
    // 무료 판 설명은 두 기간이 같다.
    for (const locale of ["ko", "en"] as const) {
      for (const [tier, count] of [["Bronze", 3], ["Silver", 4], ["Diamond", 7]] as const) {
        expect(row(locale, BEFORE_REVISION)[0]![2]).toContain(`${fanTierName(locale, tier)} ${count}`);
      }
      expect(row(locale, BEFORE_REVISION)[0]![2]).not.toMatch(/\.\.|undefined/);
    }

    at(BEFORE_REVISION);
    const pricing = render(await PricingPage({ searchParams: searchParams("ko") }));
    expect(within(within(screen.getAllByRole("table")[0]!).getByRole("row", { name: /^게임 추가 판 1판/ })).getByRole("cell", { name: /^20\s마일리지$/ })).toBeInTheDocument();
    pricing.unmount();
    for (const locale of APP_LOCALES) {
      const view = render(await ChemiGuidePage({ searchParams: searchParams(locale) }));
      const text = view.container.textContent!;
      expect(text, locale).toContain(legalDate(termsRevision.effectiveDate, locale));
      expect(text, locale).toMatch(/(?<![\d.,])20(?!\d)/);
      expect(text, locale).not.toMatch(/\{(date|previous|mileage\d+)\}/);
      view.unmount();
    }
    vi.setSystemTime(new Date(FROM_REVISION));
    const guide = render(await ChemiGuidePage({ searchParams: searchParams("ko") }));
    expect(guide.container.textContent).toContain("횟수 제한 없이 즐길 수 있어요");
    expect(guide.container.textContent).not.toContain("2027년 1월 1일");
  });

  it("shows the Chemi prices the database charges, in mileage", async () => {
    at(FROM_REVISION);
    const extra = latestSqlValues("chemi_game_price", /when 0 then (\d+)\s+when 1 then (\d+)\s+when 2 then (\d+)\s+else (\d+)/);
    const [fortune] = latestSqlValues("chemi_date_reading_price", /select (\d+)/);
    expect(extra).toHaveLength(4);
    expect(fortune).toBeDefined();

    for (const [locale, unit] of [["ko", "마일리지"], ["en", "miles"]] as const) {
      const [play, date, newYear] = commerceDocuments.pricing[locale].sections[0]!.table!.rows;
      expect(newYear![1]).toBe(play![1]); // 새해 달별 풀이도 같은 chemi_game_price 사다리를 쓴다
      expect(play![1]).toBe(`${extra.join(" → ")}\u00a0${unit}`); // 마지막 값과 단위는 한 줄
      expect(play![2]).toContain(`${extra[3]} ${unit}`);
      expect(date![1]).toBe(`${fortune} ${unit}`);

      const { container, unmount } = render(await PricingPage({ searchParams: searchParams(locale) }));
      const text = container.querySelector("main")!.textContent!;
      expect(text).not.toMatch(/포인트|\bpoints?\b|\dP\b/i);
      unmount();
    }
  });
});
