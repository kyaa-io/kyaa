// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ko from "@/features/chemi/i18n/locales/ko/chemi.json";
import en from "@/features/chemi/i18n/locales/en/chemi.json";
import { NewYearResult, type NewYearSummary } from "./result";
import type { NewYearMonths } from "./month-detail";
import { spoken } from "@/components/fan-ui/spoken-text";

vi.mock("@/features/chemi/ui/result/save-result-image", () => ({
  SaveResultImage: ({ title }: { title: string }) => <span data-save-title={title} />,
}));

afterEach(cleanup);

const monthDetail = {
  month: 12, score: 82, strongest: "fandom", gentle: "rest",
  fields: { love: 78, money: 82, work: 77, rest: 70, people: 80, fandom: 85 },
  bestDay: "2027-12-05", gentleDay: "2027-12-21",
  pillar: { heavenlyStem: "임", earthlyBranch: "자" }, stemGod: "편인", dayRelations: ["반합"],
  suggestions: ["depthFandomA", "depthRestB"],
} as const;
const free = { freeLeft: 3, cost: 0, points: 0, opened: [] } as NewYearMonths;
const show = (months: NewYearMonths = free, onOpenMonth = vi.fn(async () => true), catalog = ko, locale: "ko" | "en" = "ko") =>
  ({ onOpenMonth, ...render(<NewYearResult summary={summary} months={months} onOpenMonth={onOpenMonth} catalog={catalog} locale={locale} />) });

const summary = {
  annual: { year: 2027, pillar: { heavenlyStem: "정", earthlyBranch: "미" }, stemGod: "식신", branchGod: "편재", withDayBranch: "plain" },
  dayRelations: ["충", "반합"], score: 82, grade: { min: 80, max: 89, name: "좋은 날" }, houses: [2, 3],
  luck: { color: "노랑", number: 5, direction: "중앙" },
  fields: { love: 78, money: 82, work: 77, rest: 70, people: 80, fandom: 85 },
  flow: [71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82], best: [12, 11], gentle: 1,
} as unknown as NewYearSummary;

it("큰 글자는 올해 천간 십신으로 고른 키워드이고 충·합이면 한 줄을 덧붙인다", () => {
  const { container } = show();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("하고 싶은 걸 하는 해");
  expect(screen.getByText("큰 변화 · 인연·협력")).toBeTruthy();
  expect(container.querySelector("[data-save-title]")?.getAttribute("data-save-title")).toBe("하고 싶은 걸 하는 해");
  expect([container.querySelectorAll("li[data-best]").length, container.querySelectorAll("li[data-gentle]").length]).toEqual([2, 1]);
});

it("한마디는 최애 말투를 따른다(엘리나만 존댓말)", () => {
  show();
  expect(screen.getByText(ko.newyear.lineBan)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "엘리나" }));
  expect(screen.getByText(ko.newyear.lineYo)).toBeTruthy();
});

it("영어 결과에는 서버의 한글 값이 새지 않는다", () => {
  const { container } = show({ ...free, opened: [monthDetail] } as unknown as NewYearMonths, vi.fn(async () => true), en as typeof ko, "en");
  expect(container.querySelector("[data-newyear-month=open]")).toBeTruthy();
  expect(container.textContent).not.toMatch(/[가-힣]/);
});

it("처음에는 가장 좋은 달이 골라져 있고, 무료가 남으면 확인 창 없이 바로 연다. 현금 가격은 어디에도 없다", async () => {
  const { onOpenMonth, container } = show();
  expect(container.querySelector('ol [aria-pressed="true"]')?.textContent).toContain("12월");
  expect(screen.getByText("오늘 무료 3번 남음")).toBeTruthy();
  expect(container.textContent).not.toMatch(/₩|원/);
  fireEvent.click(screen.getByRole("button", { name: "열기" }));
  expect(onOpenMonth).toHaveBeenCalledWith(12, 0);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("무료를 다 쓰면 마일리지 값을 보이고 확인한 뒤에만 연다", async () => {
  const { onOpenMonth } = show({ freeLeft: 0, cost: 30, points: 100, opened: [] });
  expect(screen.queryByText(/오늘 무료/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "열기 · 30 마일리지" }));
  expect(onOpenMonth).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: "12월 풀이 열기" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "30 마일리지 쓰고 열기" }));
  expect(onOpenMonth).toHaveBeenCalledWith(12, 30);
});

it("마일리지가 모자라면 확인 창에서 쓸 수 없고 모으는 곳으로 안내한다", () => {
  const { onOpenMonth } = show({ freeLeft: 0, cost: 50, points: 20, opened: [] });
  fireEvent.click(screen.getByRole("button", { name: "열기 · 50 마일리지" }));
  const pay = screen.getByRole("button", { name: "50 마일리지 쓰고 열기" }) as HTMLButtonElement;
  expect(pay.disabled).toBe(true);
  expect(screen.getByText(spoken("30 마일리지 모자라요"))).toBeTruthy();
  fireEvent.click(pay);
  expect(onOpenMonth).not.toHaveBeenCalled();
});

it("연 달은 풀이를 바로 보이고 표에 연 표시를 둔다. 다른 달을 고르면 그 달의 여는 버튼이 나온다", () => {
  const { container } = show({ ...free, freeLeft: 2, opened: [monthDetail] } as unknown as NewYearMonths);
  expect(screen.getByRole("heading", { level: 3, name: "12월 풀이" })).toBeTruthy();
  expect(screen.getByText("12월 5일 (일)")).toBeTruthy();
  expect(screen.getByText(ko.readingUi.depthFandomA)).toBeTruthy();
  expect(screen.getByText(ko.readingUi.depthRestB)).toBeTruthy();
  expect(container.querySelectorAll(`[aria-label="${ko.newyear.opened}"]`)).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: /^3월/ }));
  expect(screen.getByRole("heading", { level: 3, name: "3월 풀이" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "열기" })).toBeTruthy();
  expect(screen.queryByText(ko.readingUi.depthFandomA)).toBeNull();
});

it("열지 못하면 그 달에 오류 한 줄을 둔다", async () => {
  show(free, vi.fn(async () => false));
  fireEvent.click(screen.getByRole("button", { name: "열기" }));
  expect(await screen.findByText(ko.newyear.monthFailure.replace(/\.$/, ""), { exact: false })).toBeTruthy();
});
