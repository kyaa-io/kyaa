import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import enCatalog from "@/features/chemi/i18n/locales/en/chemi.json";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { FortuneResult } from "./result";

const { toast, celebrate, getAccessToken, session, login } = vi.hoisted(() => ({
  toast: vi.fn(),
  session: { authenticated: true },
  login: vi.fn(),
  celebrate: vi.fn(),
  getAccessToken: vi.fn(async () => "session"),
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({
    ready: true,
    authenticated: session.authenticated,
    login,
    user: { id: "member" },
    getAccessToken,
  }),
}));
vi.mock("@/components/fan-ui/fan-toast", () => ({ showFanToast: toast }));
vi.mock("@/components/fan-ui/reward-celebration", () => ({
  celebrateReward: celebrate,
}));

afterEach(() => {
  session.authenticated = true;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("copies the public share URL and records completion only after a successful copy", async () => {
  const fetcher = vi.fn(async (path: string) => {
    if (path === "/api/chemi/readings")
      return Response.json({
        readingId: "reading",
        kstDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(Date.now()),
        styled: null,
        replayed: true,
        reward: {},
        result: {
          locked: false,
          score: 82,
          grade: { name: "좋은 날" },
          fields: { fandom: 88, people: 81, money: 79, rest: 83, work: 80, love: 75 },
          periods: { morning: 84, afternoon: 72, night: 88 },
          evidence: {
            dayPillar: "정유",
            yearPillar: "병오",
            relation: "무관",
            stage: "쇠",
            spirit: "화개살",
            tenGod: "식신",
            useful: "목",
            timeBasis: "시주 포함",
          },
          luck: { color: "초록", number: 3, direction: "동", item: "나무 연필" },
        },
      });
    if (path === "/api/chemi/rewards/today")
      return Response.json({ grants: [] });
    if (path === "/api/chemi/shares")
      return Response.json({
        shareId: "card",
        url: "/chemi/fortune?from=card",
      });
    return Response.json({});
  });
  const copy = vi
    .fn()
    .mockRejectedValueOnce(new Error("denied"))
    .mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal(
    "navigator",
    { clipboard: { writeText: copy }, userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: 0 },
  );
  render(<FortuneResult locale="ko" />);
  const [button] = await screen.findAllByRole("button", { name: "자랑하기" });
  // 머리: 점수·등급 다음 줄에 오늘 일진 한 줄 제목(04-3 · 01). 등급 이름은 한 번만.
  expect(screen.getAllByText("좋은 날")).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("좋아하는 일에 손이 가는 날");
  expect(screen.getByText("창하의 한마디")).toBeVisible();
  // 분야 점수는 한 판에 6줄이고, 여섯 줄 모두 풀이가 펼쳐진 채로 열린다(점신 수준의 구체적인 풀이, 195123).
  const rows = [...document.querySelectorAll("ul > li > [data-fan-collapsible] > button")];
  expect(rows.map((row) => row.textContent)).toEqual(["덕질88", "사람81", "일·학업80", "건강·쉼83", "애정75", "금전79"]);
  for (const row of rows) expect(row).toHaveAttribute("aria-expanded", "true");
  const fandom = document.getElementById("fortune-fandom")!;
  expect(fandom.textContent).toContain("밤에 영상 틀기 전에 알림부터 꺼.");
  // 총운 뒤 두 줄, 행운 구역과 코디가 접히지 않고 보인다.
  expect(screen.getByText(/오늘 제일 잘 풀리는 건 덕질이야\. 애정은 힘 빼고 가자\./)).toBeVisible();
  expect(document.getElementById("fortune-luck")!.textContent).toContain("초록 계열로 입어 봐. 나무 연필을 챙기면 더 좋고");
  expect(screen.queryByText("한 걸음 먼저")).toBeNull();
  // 열리지 않은 기능(친구와 오늘·지난 풀이·특별 부적)은 누르면 '준비 중' 알림만 뜨므로 열릴 때까지 보이지 않는다.
  for (const name of ["친구와 오늘", "지난 기록", "특별 부적 만들기"]) expect(screen.queryByText(name)).toBeNull();
  for (const item of document.querySelectorAll("nav[aria-label] [data-fan-action]")) expect(item).toHaveAttribute("href");
  fireEvent.click(rows[1]!);
  expect(rows[1]).toHaveAttribute("aria-expanded", "false");
  expect([...document.querySelector("[data-result-actions]")!.children].map((item) => item.textContent)).toEqual(["자랑하기", "다른 놀이 보기"]);
  expect(toast).not.toHaveBeenCalled();
  expect(celebrate).not.toHaveBeenCalled();
  // 자랑하기는 미리 보기 판을 열고, 판의 '링크 복사'가 실제로 보낸다(타로와 같은 판 · DF-FORT-004).
  fireEvent.click(button!);
  expect(await screen.findByRole("dialog")).toHaveTextContent("82좋은 날");
  fireEvent.click(screen.getByRole("button", { name: "링크 복사" }));
  await waitFor(() =>
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    ),
  );
  expect(fetcher.mock.calls.flat()).not.toContain(
    "/api/chemi/shares/card/done",
  );
  fireEvent.click(screen.getByRole("button", { name: "링크 복사" }));
  await waitFor(() =>
    expect(fetcher.mock.calls.flat()).toContain("/api/chemi/shares/card/done"),
  );
  expect(copy).toHaveBeenLastCalledWith(
    new URL("/chemi/fortune?from=card&locale=ko", location.origin).href,
  );
  expect(toast).toHaveBeenCalledWith(
    expect.objectContaining({ title: "링크를 복사했어요", tone: "success" }),
  );
});

it("opens login for guests without requesting a reading", async () => {
  session.authenticated = false;
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<FortuneResult locale="ko" />);
  fireEvent.click(await screen.findByRole("button", { name: "로그인" }));
  expect(login).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
});

it("retries a failed reading and offers the play tab when birth is missing", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json(
        { error: { code: "CHEMI_BIRTH_REQUIRED" } },
        { status: 409 },
      ),
    );
  vi.stubGlobal("fetch", request);
  render(<FortuneResult locale="ko" />);
  fireEvent.click(await screen.findByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByRole("link", { name: "놀기로 돌아가기" }),
  ).toHaveAttribute("href", "/chemi?locale=ko");
});

it("renders the public card for a guest and links back to Chemi", async () => {
  session.authenticated = false;
  const request = vi
    .fn()
    .mockResolvedValue(Response.json({ line: "공유한 한마디." }));
  vi.stubGlobal("fetch", request);
  render(<FortuneResult locale="ko" from="card" />);
  expect(await screen.findByText("공유한 한마디.")).toBeVisible();
  expect(
    screen.getByRole("link", { name: "뒤로 가기" }),
  ).toHaveAttribute("href", "/chemi?locale=ko");
  expect(request).toHaveBeenCalledOnce();
});

it("sends the member to the Chemi home from the main button until questions exist", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/chemi/readings"
        ? Response.json({
            readingId: "reading",
            kstDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(Date.now()),
            styled: null,
            replayed: true,
            reward: {},
            result: {
              locked: false,
              score: 82,
              grade: { name: "좋은 날" },
              fields: { fandom: 88, people: 81, money: 79, rest: 83, work: 80, love: 75 },
              periods: { morning: 84, afternoon: 72, night: 88 },
              evidence: {
                dayPillar: "정유",
                yearPillar: "병오",
                relation: "무관",
                stage: "쇠",
                spirit: "화개살",
                tenGod: "식신",
                useful: "목",
                timeBasis: "시주 포함",
              },
              luck: { color: "초록", number: 3, direction: "동", item: "나무 연필" },
            },
          })
        : Response.json({ grants: [] }),
    ),
  );
  render(<FortuneResult locale="ko" />);
  expect(await screen.findByRole("link", { name: "다른 운세 보기" })).toHaveAttribute(
    "href",
    "/chemi?locale=ko",
  );
  expect(screen.queryByText("이 결과로 질문하기")).toBeNull();
});

it("shows the passport row when today's 3 마일리지 is held for a missing passport (DF-FORT-002)", async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(Date.now());
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    if (path === "/api/chemi/readings")
      return Response.json({
        readingId: "reading", kstDate: today, styled: null, replayed: false, reward: { exp: 10 },
        result: {
          locked: false, score: 72, grade: { name: "무난한 날" },
          fields: { fandom: 74, people: 66, money: 78, rest: 66, work: 74, love: 72 },
          periods: { morning: 75, afternoon: 72, night: 72 },
          evidence: { dayPillar: "신축", yearPillar: "병오", relation: "무관", stage: "양", spirit: "월살", tenGod: "정재", useful: "목", timeBasis: "시주 포함" },
          luck: { color: "초록", number: 3, direction: "동", item: "나무 연필" },
        },
      });
    if (path === "/api/chemi/rewards/today") return Response.json({ grants: [], pending: ["changha", "elina"] });
    return Response.json({});
  }));
  render(<FortuneResult locale="ko" character="elina" />);
  const row = await screen.findByRole("link", { name: /패스포트 받고 \+3 마일리지 · 스탬프/ });
  expect(row).toHaveAttribute("href", "/c/elina?locale=ko");
  expect(within(row).getByRole("img", { name: "친밀 +10" })).toHaveTextContent("+10");
});

it("shows the deeper reading in other languages too: overview, per-period tips, open field notes and a lucky outfit (195123)", async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(Date.now());
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    if (path === "/api/chemi/readings")
      return Response.json({
        readingId: "reading", kstDate: today, styled: null, replayed: true, reward: {},
        result: {
          locked: false, score: 52, grade: { name: "쉬어 가는 날" },
          fields: { fandom: 61, people: 52, money: 58, rest: 66, work: 55, love: 50 },
          periods: { morning: 52, afternoon: 60, night: 70 },
          evidence: { dayPillar: "을미", yearPillar: "병오", relation: "충", stage: "쇠", spirit: "화개살", tenGod: "편재", useful: "목", timeBasis: "시주 포함" },
          luck: { color: "초록", number: 3, direction: "동", item: "나무 연필", luckyHour: { start: 9, end: 11 }, restHour: { start: 19, end: 21 } },
        },
      });
    return Response.json({ grants: [] });
  }));
  render(
    <ReadingCopyProvider value={enCatalog}>
      <FortuneResult locale="en" character="elina" />
    </ReadingCopyProvider>,
  );
  await screen.findByText(/Your lucky hours are 9:00–11:00\./);
  expect(screen.getByText(/Your lucky hours, 9:00–11:00, fall here\./)).toBeVisible();
  expect(screen.getByText(/Lucky look: Green tones, Wooden pencil nearby, seat facing East\./)).toBeVisible();
  const rows = [...document.querySelectorAll("ul > li > [data-fan-collapsible] > button")];
  expect(rows).toHaveLength(6);
  for (const row of rows) expect(row).toHaveAttribute("aria-expanded", "true");
  expect(document.getElementById("fortune-money")!.textContent).toContain("Close your shopping apps today");
});
