// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/benefits", useSearchParams: () => new URLSearchParams() }));
import { WalletBalances } from "./wallet-card";

afterEach(cleanup);
const points = (root: Element) => root.querySelector('[data-summary="points"] dd')!;

// 제보 199427: 굿즈 탭 마일리지 숫자 옆에 24시간 순증감을 화살표와 작은 숫자로만 보인다.
it("늘었으면 위 화살표와 숫자, 줄었으면 아래 화살표와 숫자(부호 없는 크기)를 잔액 뒤에 붙인다", () => {
  const up = render(<WalletBalances locale="ko" points={3935} tickets={72} pointsDelta={27} summary />).container;
  expect(points(up).querySelector('[data-points-delta="up"]')).toHaveTextContent(/^27$/);
  expect(points(up)).toHaveTextContent(/^3,93527$/);
  expect(points(up)).toHaveAttribute("aria-label", "3,935 마일리지, +27");
  cleanup();
  const down = render(<WalletBalances locale="ko" points={3935} tickets={72} pointsDelta={-1200} summary />).container;
  expect(points(down).querySelector('[data-points-delta="down"]')).toHaveTextContent(/^1,200$/);
  expect(points(down)).toHaveAttribute("aria-label", "3,935 마일리지, −1,200");
  // 응모권 칸에는 붙지 않는다.
  expect(down.querySelectorAll("[data-points-delta]")).toHaveLength(1);
});

it.each([0, undefined])("증감이 %s 이면 아무것도 붙이지 않는다", (delta) => {
  const view = render(<WalletBalances locale="ko" points={3935} tickets={72} pointsDelta={delta} summary />).container;
  expect(view.querySelector("[data-points-delta]")).toBeNull();
  expect(points(view)).toHaveTextContent(/^3,935$/);
  expect(points(view)).toHaveAttribute("aria-label", "3,935 마일리지");
});

it.each(["loading", "locked", "missing"] as const)("잔액이 %s 이면 증감 값이 와도 붙이지 않는다", (slot) => {
  const view = render(<WalletBalances locale="ko" points={slot} tickets={slot} pointsDelta={27} summary />).container;
  expect(view.querySelector("[data-points-delta]")).toBeNull();
});

it("10,000 이상은 짧은 표기로 보이고 읽는 이름에는 정확한 수가 남는다", () => {
  const view = render(<WalletBalances locale="ko" points={52000} tickets={72} pointsDelta={12345} summary />).container;
  expect(points(view).querySelector("[data-points-delta]")).toHaveTextContent(/^1\.2만$/);
  expect(points(view).getAttribute("aria-label")).toContain("+12,345");
});
