// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { NewYearEntry } from "./entry";

vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ getAccessToken: async () => "token", login: vi.fn() }),
}));
vi.mock("../fortune/birth-sheet", () => ({
  BirthSheet: ({ open, onSave }: { open: boolean; onSave: (birth: object) => void }) =>
    open ? <button type="button" onClick={() => onSave({ birthDate: "2020-01-01" })}>save-birth</button> : null,
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("만 14세 미만 생일은 오류가 아니라 연령 안내로 간다", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/profile/birth")
    ? new Response(JSON.stringify({ error: { code: "CHEMI_UNDER_14" } }), { status: 422 })
    : new Response(JSON.stringify({ birthRequired: true }))));
  render(<ReadingCopyProvider value={catalog}><NewYearEntry catalog={catalog} locale="ko" /></ReadingCopyProvider>);
  fireEvent.click(screen.getByRole("button", { name: catalog.readingUi.seeReading }));
  fireEvent.click(await screen.findByRole("button", { name: catalog.newyear.birth }));
  fireEvent.click(screen.getByRole("button", { name: "save-birth" }));
  expect(await screen.findByText(catalog.readingUi.age)).toBeTruthy();
  expect(screen.queryByText(catalog.readingUi.fortuneFailure)).toBeNull();
});

it("달을 열 때 보인 값을 보내고, 거절되면 서버의 지금 상태를 다시 읽는다", async () => {
  const summary = { annual: { stemGod: "식신" }, dayRelations: [], score: 82, houses: [2, 3], luck: null,
    fields: { love: 78, money: 82, work: 77, rest: 70, people: 80, fandom: 85 },
    flow: [71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82], best: [12, 11], gentle: 1 };
  const calls: [string, unknown][] = [];
  let stale = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push([url, JSON.parse(String(init.body))]);
    if (url.endsWith("/newyear/month")) return new Response(JSON.stringify({ error: { code: "CHEMI_LIMIT" } }), { status: 409 });
    const months = stale ? { freeLeft: 3, cost: 0, points: 40, opened: [] } : { freeLeft: 0, cost: 10, points: 40, opened: [] };
    stale = false;
    return new Response(JSON.stringify({ locked: false, summary, months }));
  }));
  render(<ReadingCopyProvider value={catalog}><NewYearEntry catalog={catalog} locale="ko" /></ReadingCopyProvider>);
  fireEvent.click(screen.getByRole("button", { name: catalog.readingUi.seeReading }));
  fireEvent.click(await screen.findByRole("button", { name: "12월 풀이 열기" }));
  expect(await screen.findByRole("button", { name: "10 마일리지로 12월 풀이 열기" })).toBeTruthy();
  expect(calls).toEqual([
    ["/api/chemi/newyear", {}],
    ["/api/chemi/newyear/month", { month: 12, cost: 0 }],
    ["/api/chemi/newyear", {}],
  ]);
});
