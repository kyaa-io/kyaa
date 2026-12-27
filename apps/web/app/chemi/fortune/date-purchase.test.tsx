import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FortuneReturnLink } from "../points/topup/return-link";
import { DatePurchase } from "./date-purchase";
import { spoken } from "@/components/fan-ui/spoken-text";

vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ getAccessToken: async () => "fixture" }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  history.replaceState({}, "", "/");
});

it("shows the server price before a date is selected", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ price: 7 }));
  render(<DatePurchase character="dosa" locale="ko" />);
  expect(await screen.findByRole("heading", { name: /7 마일리지/ })).toBeVisible();
});

it("shows activity earning when the production balance is short", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ balance: 1, price: 10 }));
  render(<DatePurchase character="dosa" locale="ko" />);
  fireEvent.change(screen.getByLabelText("운세를 볼 날짜"), {
    target: { value: "20270515" },
  });
  fireEvent.click(screen.getByText("가격 확인"));
  expect(await screen.findByText(spoken("9 마일리지 더 필요해요."))).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "출석하고 마일리지 받기" }),
  ).toBeTruthy();
  expect(screen.queryByText("시험 마일리지 충전")).toBeNull();
});

it.each([
  [9, "1 마일리지 더 필요해요."],
  [10, "구매 후 잔액 0 마일리지"],
  [11, "구매 후 잔액 1 마일리지"],
] as const)("quotes a 10 마일리지 purchase with a %iP balance", async (balance, message) => {
  vi.stubGlobal("fetch", async () => Response.json({ balance, price: 10 }));
  render(<DatePurchase character="dosa" locale="ko" />);
  fireEvent.change(screen.getByLabelText("운세를 볼 날짜"), {
    target: { value: "20270515" },
  });
  fireEvent.click(screen.getByText("가격 확인"));
  expect(await screen.findByText(spoken(message))).toBeTruthy();
});

it("returns to the selected date and requires confirmation again after a DEV top-up", async () => {
  const calls: { day: string; confirm: boolean }[] = [];
  let balance = 1;
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    if (!options.body) return Response.json({ price: 10 });
    calls.push(JSON.parse(String(options.body)));
    return Response.json({
      balance,
      price: 10,
      topupPath: "/chemi/points/topup",
    });
  });
  history.replaceState({}, "", "/chemi/fortune?step=result&c=yuna&r=daily");
  const props = { character: "yuna", locale: "ko" };
  const first = render(<DatePurchase {...props} />);
  fireEvent.change(screen.getByLabelText("운세를 볼 날짜"), {
    target: { value: "20270515" },
  });
  fireEvent.click(screen.getByText("가격 확인"));
  const topup = await screen.findByRole("link", { name: "시험 마일리지 충전" });
  const destination = new URL((topup as HTMLAnchorElement).href);
  first.unmount();
  history.replaceState({}, "", destination.pathname + destination.search);
  const checkout = render(<FortuneReturnLink />);
  checkout.unmount();
  history.replaceState({}, "", destination.pathname + "?paymentKey=fixture");
  const callback = render(<FortuneReturnLink />);
  const back = (
    screen.getByRole("link", {
      name: "보던 운세로 돌아가기",
    }) as HTMLAnchorElement
  ).href;
  callback.unmount();
  balance += 100;
  history.replaceState({}, "", back);
  render(<DatePurchase {...props} />);
  expect(screen.getByLabelText("운세를 볼 날짜")).toHaveValue("2027.05.15");
  fireEvent.click(screen.getByText("가격 확인"));
  expect(await screen.findByText(spoken("구매 후 잔액 91 마일리지"))).toBeTruthy();
  expect(calls.map((c) => c.confirm)).toEqual([false, false]);
  fireEvent.click(screen.getByText("취소"));
  expect(calls).toHaveLength(2);
  expect(screen.getByRole("button", { name: "가격 확인" })).toBeDisabled();
});

it("takes the date as eight digits with a wheel, never the browser date input", async () => {
  const calls: { day: string }[] = [];
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    if (!options.body) return Response.json({ price: 10 });
    calls.push(JSON.parse(String(options.body)));
    return Response.json({ balance: 12, price: 10 });
  });
  const { container } = render(<DatePurchase character="dosa" locale="ko" />);
  expect(container.querySelector('input[type="date"]')).toBeNull();
  const input = screen.getByLabelText("운세를 볼 날짜");
  expect(input).toHaveAttribute("inputmode", "numeric");
  fireEvent.change(input, { target: { value: "2027051" } });
  expect(input).toHaveValue("2027.05.1");
  expect(screen.getByRole("button", { name: "가격 확인" })).toBeDisabled();
  fireEvent.change(input, { target: { value: "20270231" } });
  expect(screen.getByText("없는 날짜예요.")).toBeVisible();
  expect(screen.getByRole("button", { name: "가격 확인" })).toBeDisabled();
  fireEvent.change(input, { target: { value: "20270515" } });
  fireEvent.click(screen.getByRole("button", { name: "가격 확인" }));
  expect(await screen.findByText(spoken("구매 후 잔액 2 마일리지"))).toBeVisible();
  expect(calls[0].day).toBe("2027-05-15");
  // 휠: 올해 앞뒤 한 해씩 세 해를 고를 수 있고, 판 제목은 생년월일이 아니다.
  fireEvent.click(screen.getByRole("button", { name: "휠로 고르기" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("운세를 볼 날짜");
  expect(screen.getByRole("spinbutton", { name: "년" })).toHaveAttribute("aria-valuemax", "3");
});

it("starts at tomorrow in Korea across a year boundary without birthday autofill", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  render(<DatePurchase character="elina" locale="ko" />);
  const input = screen.getByLabelText("운세를 볼 날짜");
  expect(input).toHaveValue("2027.01.01");
  expect(input).toHaveAttribute("autocomplete", "off");
});

it("offers the way back to the other-day panel on the deeper fortune screen too", () => {
  history.replaceState({}, "", `/chemi/points/topup?${new URLSearchParams({ returnTo: "/chemi/fortune/deep?view=week&c=yuna&date=2027-05-15#fortune-date" })}`);
  render(<FortuneReturnLink />);
  const back = new URL((screen.getByRole("link", { name: "보던 운세로 돌아가기" }) as HTMLAnchorElement).href);
  expect(back.pathname + back.search + back.hash).toBe("/chemi/fortune/deep?date=2027-05-15&c=yuna&view=week#fortune-date");
});

it("ignores a good-day return without a known purpose and other screens", () => {
  for (const returnTo of ["/chemi/fortune?c=yuna#fortune-goodday", "/chemi/fortune?goodday=luck#fortune-goodday", "/chemi/saju?date=2027-05-15#fortune-date"]) {
    sessionStorage.clear();
    history.replaceState({}, "", `/chemi/points/topup?${new URLSearchParams({ returnTo })}`);
    const view = render(<FortuneReturnLink />);
    expect(screen.queryByRole("link")).toBeNull();
    view.unmount();
  }
});
