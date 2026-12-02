import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { ExtraPlayDialog } from "./extra-play-dialog";
import { getExtraPlayCopy } from "./extra-play-copy";
import { spoken, spokenText } from "@/components/fan-ui/spoken-text";

it.each([10, 30, 50, 100])("shows the %iM price in every app language", (cost) => {
  for (const locale of APP_LOCALES) {
    const copy = getExtraPlayCopy(locale, cost);
    for (const [key, value] of Object.entries(copy)) expect(value, `${locale}.${key}`).toBeTruthy();
    expect(copy.title).toContain(String(cost));
  }
});

it("shows the remaining extra games and points before and after the spend", () => {
  render(<ExtraPlayDialog open onOpenChange={() => {}} onConfirm={() => {}} busy={false} locale="ko" points={1262} cost={30} extraRemaining={2} />);
  expect(screen.getByRole("dialog", { name: "한 판 더 · 30 마일리지" })).toBeInTheDocument();
  expect(screen.getByText(spoken("1,262 마일리지"))).toBeInTheDocument();
  expect(screen.getByText("2번")).toBeInTheDocument();
  expect(screen.getByText("1번")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "남은 추가 판 2번 → 1번" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "30 마일리지 쓰고 시작" })).toBeEnabled();
});

it("blocks the spend and points to missions when points are short", () => {
  render(<ExtraPlayDialog open onOpenChange={() => {}} onConfirm={() => {}} busy={false} locale="ko" points={5} cost={30} extraRemaining={3} />);
  expect(screen.getByRole("button", { name: "30 마일리지 쓰고 시작" })).toBeDisabled();
  expect(screen.getByText(spoken("25 마일리지 모자라요"))).toBeInTheDocument();
  // 모자라면 '5 마일리지 → 0 마일리지'처럼 빠질 것 같은 전후 값 대신 지금 값만(DF-GAME-007).
  expect(spokenText(screen.getByText("마일리지", { selector: "dt" }).closest("div")!.querySelector("dd")!)).toBe("5 마일리지");
});
