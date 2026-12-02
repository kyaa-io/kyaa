// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { ChristmasEntry } from "./entry";

vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ getAccessToken: async () => "token", login: vi.fn() }),
}));
vi.mock("@/features/chemi/ui/result/save-result-image", () => ({
  SaveResultImage: ({ title }: { title: string }) => <span data-save-title={title} />,
}));
vi.mock("../fortune/birth-sheet", () => ({ BirthSheet: () => null }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const view = () => render(<ReadingCopyProvider value={catalog}><ChristmasEntry catalog={catalog} locale="ko" /></ReadingCopyProvider>);
const paragraphs = (container: HTMLElement) => [...container.querySelectorAll("p")].map((row) => row.textContent?.replaceAll(" ", " "));

describe("크리스마스 카드 문구", () => {
  it("설명은 얻는 것을 한 문장으로 말하고 날짜를 한 덩어리로 둔다", () => {
    const { container } = view();
    expect(paragraphs(container)).toEqual(["12월 24~25일 연애운을 점수로 알려 드려요"]);
    expect(screen.getByText(catalog.christmas.holiday).tagName).toBe("SPAN");
  });

  const result = {
    locked: false, score: 82, grade: 4, topPercent: 12, opportunityDates: ["2026-12-04", "2026-12-10"],
    fortuneDate: "2026-12-24", fortune: { fields: { love: 88 }, luck: { color: "초록", direction: "서", luckyHour: { start: 15, end: 17 } },
      evidence: { dayPillar: "임신", relation: "육합" } },
    star: { date: "2026-12-25", reading: { stars: { love: 4 } } },
    nextMonth: "2027-03",
    pillars: { year: { heavenlyStem: "병", earthlyBranch: "오" }, month: { heavenlyStem: "임", earthlyBranch: "진" },
      day: { heavenlyStem: "갑", earthlyBranch: "자" }, hour: null },
  };
  const open = async (body = result) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body))));
    const rendered = view();
    fireEvent.click(screen.getByRole("button", { name: catalog.readingUi.seeReading }));
    await screen.findByRole("heading", { name: "솔크 탈출 확정" });
    return rendered;
  };

  it("결과는 기능 이름·ISO 날짜를 가운뎃점으로 잇지 않고 문장으로 보여 준다", async () => {
    const { container } = await open();
    expect(paragraphs(container)).toEqual([
      "12월이 지나면 2027년 3월 연애운이 가장 높아요",
      "솔크 탈출 지수 82%로 상위 12%예요",
      catalog.christmas.lines[4],
      "12월 24일 사주 애정 점수는 88점이에요",
      "12월 25일 별자리 애정운은 별 5개 중 4개예요",
      "행운의 색은 초록, 행운의 방향은 서, 행운 시간은 15~17시예요",
      "12월 24일 일진 임신(壬申), 내 일지와 육합 관계예요",
    ]);
    expect(container.textContent).not.toContain("·");
  });

  it("날짜 한 조각이 등급보다 먼저 나오고 지수는 그 아래에 있다", async () => {
    const { container } = await open();
    const headings = [...container.querySelectorAll("h1,h2")].map(row => row.textContent?.replace(/\u00a0/g, " "));
    expect(headings).toEqual(["올해는 솔크 탈출 가능?", "12. 4. (금) 12. 10. (목)", "솔크 탈출 확정"]);
    const text = container.textContent!;
    expect(text.indexOf(catalog.christmas.datesLabel)).toBeLessThan(text.indexOf("솔크 탈출 확정"));
    expect(text.indexOf("솔크 탈출 확정")).toBeLessThan(text.indexOf("솔크 탈출 지수"));
  });

  it("기회 날이 없으면 날짜 조각을 두지 않는다", async () => {
    const { container } = await open({ ...result, opportunityDates: [] });
    expect(container.textContent).not.toContain(catalog.christmas.datesLabel);
    expect(container.querySelectorAll("h2")).toHaveLength(1);
  });

  it("사주 근거는 접혀 있다가 열면 한글 글자와 내 일간 칸을 보여 준다", async () => {
    const { container } = await open();
    const trigger = screen.getByRole("button", { name: catalog.christmas.basis });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const mine = container.querySelector("[data-me]")!;
    expect(mine.textContent).toContain("갑");
    expect(mine.textContent).toContain("甲");
    expect(mine.parentElement!.textContent).toContain(`${catalog.christmas.basisPillars[1]}${catalog.christmas.basisMe}`);
    // 시간을 모르면 여섯 글자만 그린다.
    expect(container.querySelectorAll("[data-fan-hanja='inline']")).toHaveLength(6);
  });
});
