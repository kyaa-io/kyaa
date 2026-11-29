import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FusionReveal } from "./fusion-reveal";

const mount = (day = "2026-11-30") => render(<FusionReveal day={day} label="몰아보기" skipLabel="건너뛰기"><p>결과</p></FusionReveal>);

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

it("그날 처음 열면 융합 연출을 보이고 2.8초 뒤 결과를 연다", () => {
  mount();
  expect(screen.getByRole("status", { name: "몰아보기" })).toHaveAttribute("data-fusion", "play");
  expect(screen.queryByText("결과")).toBeNull();
  act(() => { vi.advanceTimersByTime(2799); });
  expect(screen.queryByText("결과")).toBeNull();
  act(() => { vi.advanceTimersByTime(1); });
  expect(screen.getByText("결과")).toBeVisible();
  expect(screen.queryByRole("status")).toBeNull();
});

it("건너뛰기를 누르면 바로 결과를 연다", () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
  expect(screen.getByText("결과")).toBeVisible();
});

it("같은 날 다시 열면 연출 없이 결과가 바로 나오고, 다음 날은 다시 나온다", () => {
  mount().unmount();
  mount();
  expect(screen.getByText("결과")).toBeVisible();
  expect(screen.queryByRole("status")).toBeNull();
  mount("2026-12-01");
  expect(screen.getByRole("status")).toBeVisible();
});

it("저장소를 못 쓰면 연출 없이 결과를 연다", () => {
  const blocked = () => { throw new Error("blocked"); };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
  mount();
  expect(screen.getByText("결과")).toBeVisible();
  vi.unstubAllGlobals();
});

it("움직임을 줄이면 정지 그림만 1.4초 보인다", () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  mount();
  expect(screen.getByRole("status")).toHaveAttribute("data-fusion", "still");
  act(() => { vi.advanceTimersByTime(1400); });
  expect(screen.getByText("결과")).toBeVisible();
  vi.unstubAllGlobals();
});

it("개발 모드(효과 두 번 실행)에서도 연출이 꺼지지 않는다", async () => {
  const { StrictMode } = await import("react");
  render(<StrictMode><FusionReveal day="2026-11-30" label="몰아보기" skipLabel="건너뛰기"><p>결과</p></FusionReveal></StrictMode>);
  expect(screen.getByRole("status")).toBeVisible();
});
