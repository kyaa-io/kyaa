import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReadingCreatorPicker } from "./reading-creator-picker";
import { choiceContentOf, creatorChoiceHref, needsCreatorChoice } from "./creator-choice";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import ko from "@/features/chemi/i18n/locales/ko/chemi.json";
import { home as copy } from "@/features/chemi/i18n/locales/ko/chemi.json";
import { ChemiHome } from "@/app/chemi/home";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: false }) }));

afterEach(() => replace.mockClear());

it("고르기가 필요한 풀이 주소만 알아본다(저장된 결과 주소·게임은 제외)", () => {
  expect(choiceContentOf("/chemi/fortune?locale=ko")).toBe("fortune");
  expect(choiceContentOf("/chemi/star?locale=ko")).toBe("star");
  expect(choiceContentOf("/chemi/moabogi?locale=ko")).toBe("moabogi");
  expect(choiceContentOf("/chemi/fortune?locale=ko&c=elina&step=result")).toBeNull();
  expect(choiceContentOf("/chemi/games/run?locale=ko")).toBeNull();
  expect(choiceContentOf("/chemi/type?locale=ko")).toBeNull();
  expect(choiceContentOf(null)).toBeNull();
  expect(needsCreatorChoice("elina", false)).toBe(false);
  expect(needsCreatorChoice(undefined, false)).toBe(true);
  expect(needsCreatorChoice(undefined, true)).toBe(false);
  expect(creatorChoiceHref("tarot/spread", "ja", "yuna")).toBe("/chemi/tarot/spread?locale=ja&c=yuna");
});

it("주소로 바로 들어오면 전용 화면이 아니라 모달이 뜨고, 고르면 ?c= 주소로 가며, 닫으면 케미 목록으로 간다", () => {
  render(<ReadingCopyProvider value={ko}><ReadingCreatorPicker content="saju" locale="ko" /></ReadingCopyProvider>);
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveAccessibleName("최애");
  expect(screen.getByRole("link", { name: "창하" })).toHaveAttribute("href", "/chemi/saju?locale=ko&c=changha");
  expect(screen.getByRole("link", { name: "엘리나" })).toHaveAttribute("href", "/chemi/saju?locale=ko&c=elina");
  expect(screen.getByRole("link", { name: "유나" })).toHaveAttribute("href", "/chemi/saju?locale=ko&c=yuna");
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(replace).toHaveBeenCalledWith("/chemi?locale=ko");
});

it("onChoose 를 주면 이동 없이 고른 최애만 넘긴다", () => {
  const onChoose = vi.fn();
  render(<ReadingCopyProvider value={ko}><ReadingCreatorPicker content="fortune" locale="ko" onChoose={onChoose} /></ReadingCopyProvider>);
  expect(screen.getByRole("dialog")).toHaveAccessibleName("오늘의 운세");
  fireEvent.click(screen.getByRole("button", { name: "유나" }));
  expect(onChoose).toHaveBeenCalledWith("yuna");
});

it("케미 목록에서 풀이 줄을 누르면 이동하지 않고 그 자리에서 고르고, 게임 줄은 그대로 이동한다", () => {
  render(<ChemiHome weeklyRankings={false} matchAvailable preview copy={copy} locale="ko" growth={false}
    choiceLabels={{ todayFortune: "오늘의 운세", favorite: "최애", close: "닫기" }} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  const row = screen.getByRole("link", { name: copy.fortune });
  expect(fireEvent.click(row)).toBe(false);
  expect(screen.getByRole("dialog")).toHaveAccessibleName("오늘의 운세");
  expect(screen.getByRole("link", { name: "엘리나" })).toHaveAttribute("href", "/chemi/fortune?locale=ko&c=elina");
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  act(() => {});
  expect(screen.queryByRole("dialog")).toBeNull();
  // 게임 줄은 막지 않는다.
  expect(fireEvent.click(screen.getByRole("link", { name: copy.run }))).toBe(true);
});

it("고르면 창이 닫히지 않고 제목이 고른 최애 이름으로 바뀌며 고른 줄만 남은 채 이어진다", () => {
  render(<ReadingCopyProvider value={ko}><ReadingCreatorPicker content="saju" locale="ko" /></ReadingCopyProvider>);
  const link = screen.getByRole("link", { name: "엘리나" });
  fireEvent.click(link);
  expect(screen.getByRole("dialog")).toHaveAccessibleName("엘리나");
  expect(screen.queryByRole("link", { name: "창하" })).toBeNull();
  expect(screen.queryByRole("link", { name: "유나" })).toBeNull();
  expect(screen.getByRole("link", { name: "엘리나" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "엘리나" })).toBe(link);
});
