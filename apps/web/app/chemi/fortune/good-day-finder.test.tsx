import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { spoken } from "@/components/fan-ui/spoken-text";
import { FortuneReturnLink } from "../points/topup/return-link";
import { GoodDayFinder } from "./good-day-finder";

vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ getAccessToken: async () => "fixture" }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const result = {
  purpose: "work",
  from: "2026-12-28",
  to: "2027-01-26",
  days: [{ day: "2027-01-05", score: 92, total: 84 }, { day: "2026-12-30", score: 88, total: 80 }, { day: "2027-01-12", score: 85, total: 79 }],
};

it("shows the shared date price in the heading", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ price: 10 }));
  render(<GoodDayFinder character="changha" locale="ko" />);
  expect(await screen.findByRole("heading", { name: /좋은 날 찾기 · 10 마일리지/ })).toBeVisible();
});

it("asks for confirmation with the price before charging, for the chosen purpose", async () => {
  const bodies: { purpose: string; confirm: boolean }[] = [];
  vi.stubGlobal("fetch", async (_url: string, options?: RequestInit) => {
    if (!options?.body) return Response.json({ price: 10 });
    const body = JSON.parse(String(options.body));
    bodies.push(body);
    return Response.json(body.confirm ? { price: 10, balance: 15, readingId: "r1", result } : { price: 10, balance: 25 });
  });
  render(<GoodDayFinder character="changha" locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "일·학업" }));
  fireEvent.click(screen.getByText("가격 확인"));
  expect(await screen.findByText(spoken("구매 후 잔액 15 마일리지"))).toBeTruthy();
  expect(bodies).toEqual([{ character: "changha", purpose: "work", confirm: false }]);
  fireEvent.click(screen.getByRole("button", { name: /좋은 날 보기/ }));
  expect(await screen.findByText("일·학업엔 1월 5일 (화), 이날이 제일 좋아. 그날로 잡아 두자.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(bodies.at(-1)).toEqual({ character: "changha", purpose: "work", confirm: true });
});

it("sends a short balance to the earning paths without a confirm button", async () => {
  vi.stubGlobal("fetch", async (_url: string, options?: RequestInit) =>
    Response.json(options?.body ? { price: 10, balance: 3 } : { price: 10 }));
  render(<GoodDayFinder character="dosa" locale="ko" />);
  fireEvent.click(screen.getByText("가격 확인"));
  expect(await screen.findByText(spoken("7 마일리지 더 필요해요."))).toBeTruthy();
  expect(screen.queryByRole("button", { name: /좋은 날 보기/ })).toBeNull();
});

it("shows a saved result straight away when the server replays it", async () => {
  vi.stubGlobal("fetch", async (_url: string, options?: RequestInit) =>
    Response.json(options?.body ? { price: 0, balance: 30, readingId: "r1", result: { ...result, purpose: "love" }, replayed: true } : { price: 10 }));
  render(<GoodDayFinder character="elina" locale="ko" />);
  fireEvent.click(screen.getByText("가격 확인"));
  expect(await screen.findByText(/이날이 제일 좋아요/)).toBeTruthy();
});

it.each([
  ["/chemi/fortune?step=result&c=dosa&r=daily", "/chemi/fortune"],
  ["/chemi/fortune/deep?view=week&c=dosa", "/chemi/fortune/deep"],
])("comes back from top-up to the good-day panel with the chosen purpose (%s)", async (start, pathname) => {
  const bodies: { purpose: string }[] = [];
  let balance = 3;
  vi.stubGlobal("fetch", async (_url: string, options?: RequestInit) => {
    if (!options?.body) return Response.json({ price: 10 });
    bodies.push(JSON.parse(String(options.body)));
    return Response.json({ price: 10, balance, topupPath: "/chemi/points/topup" });
  });
  history.replaceState({}, "", start);
  const first = render(<GoodDayFinder character="dosa" locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "금전" }));
  fireEvent.click(screen.getByText("가격 확인"));
  const topup = await screen.findByRole("link", { name: "시험 마일리지 충전" });
  const destination = new URL((topup as HTMLAnchorElement).href);
  first.unmount();
  history.replaceState({}, "", destination.pathname + destination.search);
  render(<FortuneReturnLink />).unmount();
  // 토스는 쿼리 없이 충전 화면으로 돌려보낸다. 세션에 남긴 주소로 돌아간다.
  history.replaceState({}, "", destination.pathname + "?paymentKey=fixture");
  const callback = render(<FortuneReturnLink />);
  const back = new URL((screen.getByRole("link", { name: "보던 운세로 돌아가기" }) as HTMLAnchorElement).href);
  callback.unmount();
  expect(back.pathname).toBe(pathname);
  expect(back.hash).toBe("#fortune-goodday");
  expect(back.searchParams.get("c")).toBe("dosa");
  balance += 100;
  history.replaceState({}, "", back.pathname + back.search + back.hash);
  render(<GoodDayFinder character="dosa" locale="ko" />);
  expect(screen.getByRole("button", { name: "금전" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByText("가격 확인"));
  expect(await screen.findByRole("button", { name: /좋은 날 보기/ })).toBeTruthy();
  expect(bodies.map((body) => body.purpose)).toEqual(["money", "money"]);
});

it("keeps the purpose picked after a restore in the address, so a refresh does not jump back", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ price: 10 }));
  const pushed = vi.spyOn(history, "pushState");
  history.replaceState({}, "", "/chemi/fortune?c=dosa&goodday=people#fortune-goodday");
  render(<GoodDayFinder character="dosa" locale="ko" />);
  expect(screen.getByRole("button", { name: "사람" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "금전" }));
  const url = new URL(window.location.href);
  expect(url.searchParams.get("goodday")).toBe("money");
  expect(url.searchParams.get("c")).toBe("dosa");
  expect(url.hash).toBe("#fortune-goodday");
  expect(pushed).not.toHaveBeenCalled();
  pushed.mockRestore();
});

it("leaves the address alone when the panel was not restored from a top-up", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ price: 10 }));
  history.replaceState({}, "", "/chemi/fortune?c=dosa");
  render(<GoodDayFinder character="dosa" locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "금전" }));
  expect(window.location.search).toBe("?c=dosa");
});
