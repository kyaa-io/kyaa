import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import fixture from "./reading.fixture.json";
import { StarChart } from "./chart";
import { StarResult } from "./result";
import type { StarReading } from "./reading";

const { toast, celebrate, getAccessToken } = vi.hoisted(() => ({
  toast: vi.fn(),
  celebrate: vi.fn(),
  getAccessToken: vi.fn(async () => "session"),
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ ready: true, authenticated: true, login: vi.fn(), user: { id: "member" }, getAccessToken }),
}));
vi.mock("@/components/fan-ui/fan-toast", () => ({ showFanToast: toast }));
vi.mock("@/components/fan-ui/reward-celebration", () => ({ celebrateReward: celebrate }));

const reading = { ...fixture, replayed: true } as unknown as StarReading;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("shows the four areas with star names, the three reasons and the sun and moon signs", () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ grants: [] })));
  render(<StarResult locale="ko" reading={reading} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("한 박자 쉬어 가는 날");
  // 별점은 글자 이름이 있다(총운은 1440 열에도 한 번 더 있다).
  expect(screen.getAllByRole("img", { name: "돈 별점 5개 중 4개" })).toHaveLength(1);
  expect(screen.getAllByRole("img", { name: "총운 별점 5개 중 2개" }).length).toBeGreaterThan(0);
  const why = screen.getByRole("heading", { name: "왜 그런지" }).closest("section")!;
  expect(within(why).getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByText("오늘 가장 밝은 곳")).toBeTruthy();
  const chart = screen.getByRole("heading", { name: "내 출생 차트" }).closest("section")!;
  expect(within(chart).getByText("황소")).toBeTruthy();
  expect(within(chart).getByText("게")).toBeTruthy();
});

it("opens the full chart from the summary", () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ grants: [] })));
  const onChart = vi.fn();
  render(<StarResult locale="ko" reading={reading} character="changha" backHref="/chemi/star" onChart={onChart} onAsk={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: /전체 보기/ }));
  expect(onChart).toHaveBeenCalledOnce();
});

it("opens the share card and copies the public URL; completion is recorded only after a successful copy", async () => {
  const fetcher = vi.fn(async (path: string) => {
    if (path === "/api/chemi/rewards/today") return Response.json({ grants: [] });
    if (path === "/api/chemi/shares") return Response.json({ shareId: "card", url: "/chemi/star?from=card" });
    return Response.json({});
  });
  const copy = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValueOnce(undefined);
  vi.stubGlobal("fetch", fetcher);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copy } });
  render(<StarResult locale="ko" reading={reading} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  fireEvent.click(screen.getAllByRole("button", { name: "자랑하기" })[0]!);
  const dialog = await screen.findByRole("dialog");
  const card = dialog.querySelector("[data-star-share-card]")!;
  expect(within(card as HTMLElement).getByText("한 박자 쉬어 가는 날")).toBeTruthy();
  expect(within(card as HTMLElement).getByText("황소자리")).toBeTruthy();
  expect(within(card as HTMLElement).getByText(/^“.+”$/)).toBeTruthy();
  const copyLink = within(dialog).getByRole("button", { name: "링크 복사" });
  fireEvent.click(copyLink);
  await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "복사하지 못했어요", tone: "error" }));
  expect(fetcher.mock.calls.some(([path]) => String(path).includes("/done"))).toBe(false);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "링크 복사" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "결과를 복사했어요", tone: "success" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([path]) => String(path).includes("/done"))).toBe(true));
});

it("keeps one secondary row under the ask button: share and other games, with no extra way out", () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ grants: [] })));
  render(<StarResult locale="ko" reading={reading} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  expect(screen.queryByRole("link", { name: "다른 주제" })).toBeNull();
  expect(screen.queryByRole("link", { name: "다른 운세 보기" })).toBeNull();
  // 같은 줄을 390(본문 끝)과 1024+(최애 한마디 판)에 한 번씩 둔다. 화면에는 하나만 보인다.
  const rows = [...document.querySelectorAll("[data-result-actions]")];
  expect(rows).toHaveLength(2);
  for (const row of rows) expect([...row.children].map((item) => item.textContent)).toEqual(["자랑하기", "다른 놀이 보기"]);
});

it("tags each reason with a different area before repeating one", () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ grants: [] })));
  const many = {
    ...reading,
    result: {
      ...reading.result,
      reasons: ["Moon", "Sun", "Venus", "Mercury", "Saturn"].map((body, index) => ({
        body, target: "Sun", angle: 60, hour: 10, applying: true, score: 5 - index, exitDate: "2026-11-25",
      })),
    },
  } as unknown as StarReading;
  render(<StarResult locale="ko" reading={many} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  const why = screen.getByRole("heading", { name: "왜 그런지" }).closest("section")!;
  const tags = within(why).getAllByRole("listitem").map((item) => item.querySelector("[class*=tag]")?.textContent);
  expect(new Set(tags).size).toBe(3);
});

it("draws the wheel with all twelve signs and ten planets, and the chart sections", () => {
  const { container } = render(
    <StarChart locale="ko" reading={reading} character="elina" onBack={() => {}} />,
  );
  const wheel = container.querySelector("svg[role=img]")!;
  expect(wheel.querySelectorAll("text")).toHaveLength(12);
  expect(wheel.querySelectorAll("circle[r='5'], circle[r='3.5']")).toHaveLength(10);
  expect(screen.getByRole("heading", { name: "행성 10개" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "타고난 성향" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("황소의 고집, 게의 다정함");
});

it("says whether the birth time was used, on the result and on the chart", () => {
  const unknown = render(<StarResult locale="ko" reading={reading} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  expect(screen.getByText("태어난 시간 없이 본 운세")).toBeTruthy();
  unknown.unmount();
  const exact = { ...reading, result: { ...reading.result, timeKnown: true } } as StarReading;
  const result = render(<StarResult locale="ko" reading={exact} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  expect(screen.getByText("태어난 시각으로 본 운세")).toBeTruthy();
  expect(screen.queryByText("태어난 시간 없이 본 운세")).toBeNull();
  result.unmount();
  render(<StarChart locale="ko" reading={exact} character="changha" onBack={() => {}} />);
  expect(screen.getByText("태어난 시간까지 넣어 계산했어요")).toBeTruthy();
});

it("shows the rising sign as 첫인상 only when time and birthplace gave one, otherwise 모름", () => {
  const unknown = render(<StarChart locale="ko" reading={reading} character="changha" onBack={() => {}} />);
  expect(unknown.container.querySelector("[data-star-ascendant]")?.textContent).toBe("첫인상모름");
  unknown.unmount();
  const placed = { ...reading, result: { ...reading.result, timeKnown: true, ascendant: "gemini" } } as StarReading;
  const { container } = render(<StarChart locale="ko" reading={placed} character="changha" onBack={() => {}} />);
  expect(container.querySelector("[data-star-ascendant]")?.textContent).toBe("첫인상쌍둥이");
});

it.each(["en", "ja", "zh-Hans", "zh-Hant", "es", "fr", "id", "mn", "pt", "ru", "th", "vi"] as const)(
  "renders a completed star reading without Korean copy in %s",
  async (locale) => {
    const catalog = (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ grants: [] })));
    const { container } = render(
      <ReadingCopyProvider value={catalog}>
        <StarResult locale={locale} reading={reading} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />
      </ReadingCopyProvider>,
    );
    expect(container.querySelector("[data-star-result]")?.textContent).not.toMatch(/[가-힣]/);
  },
);

it.each(["en", "ja", "zh-Hans", "zh-Hant", "es", "fr", "id", "mn", "pt", "ru", "th", "vi"] as const)(
  "renders the birth chart without Korean text or labels in %s",
  async (locale) => {
    const catalog = (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default;
    for (const character of ["changha", "elina", "yuna", "dosa"] as const) {
      const { container, unmount } = render(
        <ReadingCopyProvider value={catalog}>
          <StarChart locale={locale} reading={reading} character={character} onBack={() => {}} />
        </ReadingCopyProvider>,
      );
      const chart = container.querySelector("[data-star-chart]")!;
      const labels = [...chart.querySelectorAll("[aria-label],[alt],[title],svg title")]
        .map((node) => ["aria-label", "alt", "title"].map((name) => node.getAttribute(name) ?? "").join(" ") + (node.tagName === "title" ? node.textContent : ""));
      expect([chart.textContent ?? "", ...labels].filter((text) => /[가-힣]/.test(text))).toEqual([]);
      unmount();
    }
  },
);

it("shows how many questions are left on the ask button, like the fortune result (K-4f2dc9, DOGFOOD-CHEMI-DEV-1227PM #7)", async () => {
  const fetcher = vi.fn(async (path: string) => {
    if (path.startsWith("/api/chemi/ask?")) return Response.json({ left: 2 });
    return Response.json({ grants: [] });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<StarResult locale="ko" reading={reading} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  const ask = (await screen.findAllByText("질문 2개"))[0]!.closest("a, button");
  expect(ask?.textContent).toContain("이 결과로 질문하기");
  expect(fetcher).toHaveBeenCalledWith(`/api/chemi/ask?r=${reading.readingId}&c=changha`, expect.anything());
});

it("says the result switches tomorrow when the birth info changed after today's reading, with the same words as the MY tile", () => {
  const plain = render(<StarResult locale="ko" reading={reading} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
  expect(screen.queryByText(/^내일부터/)).toBeNull();
  plain.unmount();
  for (const [birthChange, words] of [["place", "내일부터 새 태어난 곳으로 봐요"], ["time", "내일부터 새 태어난 시간으로 봐요"], ["birth", "내일부터 새 생일"]] as const) {
    const view = render(<StarResult locale="ko" reading={{ ...reading, birthChange }} character="changha" backHref="/chemi/star" onChart={() => {}} onAsk={() => {}} />);
    expect(screen.getByText(words)).toBeTruthy();
    view.unmount();
  }
});
