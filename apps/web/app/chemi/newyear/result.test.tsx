// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ko from "@/features/chemi/i18n/locales/ko/chemi.json";
import en from "@/features/chemi/i18n/locales/en/chemi.json";
import { NewYearResult, type NewYearSummary } from "./result";

vi.mock("@/features/chemi/ui/result/save-result-image", () => ({
  SaveResultImage: ({ title }: { title: string }) => <span data-save-title={title} />,
}));

afterEach(cleanup);

const summary = {
  annual: { year: 2027, pillar: { heavenlyStem: "정", earthlyBranch: "미" }, stemGod: "식신", branchGod: "편재", withDayBranch: "plain" },
  dayRelations: ["충", "반합"], score: 82, grade: { min: 80, max: 89, name: "좋은 날" }, houses: [2, 3],
  luck: { color: "노랑", number: 5, direction: "중앙" },
  fields: { love: 78, money: 82, work: 77, rest: 70, people: 80, fandom: 85 },
  flow: [71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82], best: [12, 11], gentle: 1,
} as unknown as NewYearSummary;

it("큰 글자는 올해 천간 십신으로 고른 키워드이고 충·합이면 한 줄을 덧붙인다", () => {
  const { container } = render(<NewYearResult summary={summary} catalog={ko} locale="ko" />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("하고 싶은 걸 하는 해");
  expect(screen.getByText("큰 변화 · 인연·협력")).toBeTruthy();
  expect(container.querySelector("[data-save-title]")?.getAttribute("data-save-title")).toBe("하고 싶은 걸 하는 해");
  expect([container.querySelectorAll("li[data-best]").length, container.querySelectorAll("li[data-gentle]").length]).toEqual([2, 1]);
});

it("한마디는 최애 말투를 따른다(엘리나만 존댓말)", () => {
  render(<NewYearResult summary={summary} catalog={ko} locale="ko" />);
  expect(screen.getByText(ko.newyear.lineBan)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "엘리나" }));
  expect(screen.getByText(ko.newyear.lineYo)).toBeTruthy();
});

it("영어 결과에는 서버의 한글 값이 새지 않는다", () => {
  const { container } = render(<NewYearResult summary={summary} catalog={en as typeof ko} locale="en" />);
  expect(container.textContent).not.toMatch(/[가-힣]/);
});
