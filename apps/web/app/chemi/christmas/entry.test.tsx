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

  it("결과는 기능 이름·ISO 날짜를 가운뎃점으로 잇지 않고 문장으로 보여 준다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      locked: false, score: 82, grade: 4, topPercent: 12, opportunityDates: ["2026-12-04", "2026-12-10"],
      fortuneDate: "2026-12-24", fortune: { fields: { love: 88 }, luck: { color: "초록", direction: "서", luckyHour: { start: 15, end: 17 } } },
      star: { date: "2026-12-25", reading: { stars: { love: 4 } } },
    }))));
    const { container } = view();
    fireEvent.click(screen.getByRole("button", { name: catalog.readingUi.seeReading }));
    expect(await screen.findByRole("heading", { name: "솔크 탈출 확정" })).toBeTruthy();
    expect(paragraphs(container)).toEqual([
      "솔크 탈출 지수 82%로 상위 12%예요",
      catalog.christmas.lines[4],
      "솔크 탈출 확률 높은 날은 12월 4일과 12월 10일이에요",
      "12월 24일 사주 애정 점수는 88점이에요",
      "12월 25일 별자리 애정운은 별 5개 중 4개예요",
      "행운의 색은 초록, 행운의 방향은 서, 행운 시간은 15~17시예요",
    ]);
    expect(container.textContent).not.toContain("·");
  });
});
