import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { koreanDay } from "@/features/chemi/ui/result/daypart-note";
import { FortuneResult } from "./result";
import { koreanDaypartLines } from "./daypart-copy";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import en from "@/features/chemi/i18n/locales/en/chemi.json";

const { sendSoon } = vi.hoisted(() => ({ sendSoon: vi.fn() }));
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({
    ready: true,
    authenticated: true,
    login: vi.fn(),
    user: { id: "member" },
    getAccessToken: async () => "session",
  }),
}));
vi.mock("@/features/analytics/client/ga4-client", () => ({ sendGa4EventSoon: sendSoon }));

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function stubReading(kstDate: string, replayed = false) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/chemi/readings"
        ? Response.json({
            readingId: "reading",
            kstDate,
            styled: null,
            replayed,
            reward: {},
            result: {
              locked: false,
              score: 82,
              grade: { name: "좋은 날" },
              fields: { fandom: 88, people: 81, money: 79, rest: 83, work: 80, love: 75 },
              periods: { morning: 84, afternoon: 72, night: 88 },
              evidence: { dayPillar: "정유", yearPillar: "병오", relation: "무관", stage: "쇠", spirit: "화개살", tenGod: "식신", useful: "목", timeBasis: "시주 포함" },
              luck: { color: "초록", number: 3, direction: "동", item: "나무 연필" },
            },
          })
        : Response.json({ grants: [] }),
    ),
  );
}

const notes = () => [...document.querySelectorAll<HTMLElement>("[data-daypart-note]")].map((node) => [node.dataset.daypartNote, node.textContent]);

it("opens only the morning note at 08:30 and shows the opening hour on the closed ones", async () => {
  vi.setSystemTime(new Date(2026, 10, 29, 8, 30));
  stubReading(koreanDay(new Date()));
  render(<FortuneResult locale="ko" />);
  await screen.findByRole("heading", { level: 1 });
  expect(notes()).toEqual([
    ["open", koreanDaypartLines.changha.morning.high],
    ["locked", "11:00"],
    ["locked", "17:00"],
  ]);
  // 점수와 한 줄 풀이는 닫힌 칸에서도 처음부터 보인다.
  const times = document.querySelector("section [class*=times]") as HTMLElement;
  expect(within(times).getByText(/5~11시 · 급한 일부터 끝내기 좋아/)).toBeVisible();
  expect(within(times).getAllByRole("progressbar")).toHaveLength(3);
});

it("opens afternoon at 11:00 and everything by 17:00", async () => {
  vi.setSystemTime(new Date(2026, 10, 29, 11, 0));
  stubReading(koreanDay(new Date()));
  const { unmount } = render(<FortuneResult locale="ko" />);
  await screen.findByRole("heading", { level: 1 });
  expect(notes().map(([state]) => state)).toEqual(["open", "open", "locked"]);
  unmount();
  vi.setSystemTime(new Date(2026, 10, 29, 23, 59));
  stubReading(koreanDay(new Date()));
  render(<FortuneResult locale="ko" />);
  await screen.findByRole("heading", { level: 1 });
  expect(notes().map(([state]) => state)).toEqual(["open", "open", "open"]);
});

it("keeps all three closed before 05:00 and opens all of a past Korean day", async () => {
  vi.setSystemTime(new Date(2026, 10, 29, 4, 59));
  stubReading(koreanDay(new Date()));
  const { unmount } = render(<FortuneResult locale="ko" />);
  await screen.findByRole("heading", { level: 1 });
  expect(notes().map(([, text]) => text)).toEqual(["05:00", "11:00", "17:00"]);
  unmount();
  stubReading("2000-01-01");
  render(<FortuneResult locale="ko" />);
  await screen.findByRole("heading", { level: 1 });
  expect(notes().map(([state]) => state)).toEqual(["open", "open", "open"]);
});

it("speaks in the selected character's voice and in the interface language elsewhere", async () => {
  vi.setSystemTime(new Date(2026, 10, 29, 20, 0));
  stubReading(koreanDay(new Date()));
  const { unmount } = render(<FortuneResult locale="ko" character="dosa" />);
  await screen.findByRole("heading", { level: 1 });
  expect(notes().map(([, text]) => text)).toEqual([
    koreanDaypartLines.dosa.morning.high,
    koreanDaypartLines.dosa.afternoon.mid,
    koreanDaypartLines.dosa.night.high,
  ]);
  unmount();
  render(<ReadingCopyProvider value={en}><FortuneResult locale="en" /></ReadingCopyProvider>);
  await screen.findByRole("heading", { level: 1 });
  expect(notes()[0]![1]).toBe("Your head is clear right now. Pick the task you have been avoiding and finish it before noon.");
});

it("records each opened note once and a revisit with the number of open notes", async () => {
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0));
  stubReading(koreanDay(new Date()), true);
  render(<FortuneResult locale="ko" />);
  await screen.findByRole("heading", { level: 1 });
  expect(sendSoon.mock.calls).toEqual([
    ["chemi_daypart_revisit", { opened: 2 }],
    ["chemi_daypart_open", { period: "morning" }],
    ["chemi_daypart_open", { period: "afternoon" }],
  ]);
});

it("records nothing for a past day", async () => {
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0));
  stubReading("2000-01-01", true);
  render(<FortuneResult locale="ko" />);
  await screen.findByRole("heading", { level: 1 });
  expect(sendSoon).not.toHaveBeenCalled();
});
