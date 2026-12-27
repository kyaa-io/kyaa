import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ko from "@/features/chemi/i18n/locales/ko/chemi.json";
import { matchCopy } from "./copy";
import { matchWays, MatchScreen } from "./screen";

const token = vi.hoisted(() => async () => "session");
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ ready: true, authenticated: true, login: vi.fn(), user: { id: "member" }, getAccessToken: token }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("counts soft aspects per planet and hard aspects as friction", () => {
  expect(
    matchWays([
      { mine: "Venus", theirs: "Sun", angle: 120 },
      { mine: "Sun", theirs: "Venus", angle: 60 },
      { mine: "Moon", theirs: "Sun", angle: 90 },
      { mine: "Mercury", theirs: "Mars", angle: 180 },
    ]),
  ).toEqual([2, 0, 0, 2]);
});

it("has every label in all twelve languages", () => {
  for (const locale of ["ko", "en", "es", "fr", "id", "ja", "pt", "ru", "th", "vi", "zh-Hans", "zh-Hant"] as const) {
    const copy = matchCopy(locale);
    expect([...copy.domains, ...copy.strengths, copy.aspects, copy.fourWays, copy.who, copy.freeToday, copy.freeNone].every(Boolean)).toBe(true);
    expect(copy.seeWith("A")).toContain("A");
    expect(Object.keys(copy.planets)).toEqual(["Sun", "Moon", "Mercury", "Venus", "Mars"]);
  }
});

it("picks a saved partner, shows four meters and the closest aspects, and explains the daily limit", async () => {
  let limit = false;
  let posts = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/chemi/readings") posts += 1;
      if (path === "/api/chemi/profile")
        return Response.json({ birth: { birthDate: "1995-05-05" }, partners: [{ id: "p1", nickname: "민지", birthDate: "1997-03-12" }, { id: "p2", nickname: "동생", birthDate: "2001-11-03" }] });
      if (limit) return Response.json({ error: { code: "CHEMI_PAYMENT_REQUIRED" } }, { status: 402 });
      return Response.json({ result: { connections: [{ mine: "Moon", theirs: "Sun", angle: 120, error: 1 }, { mine: "Sun", theirs: "Mars", angle: 90, error: 2 }, { mine: "Sun", theirs: "Jupiter", angle: 0, error: 3 }] } });
    }),
  );
  render(<MatchScreen locale="ko" character="changha" birthCopy={ko.myBirth as never} />);
  fireEvent.click(await screen.findByRole("button", { name: "민지와 보기" }));
  expect(await screen.findByRole("heading", { level: 1, name: "나 × 민지" })).toBeVisible();
  expect(screen.getByRole("img", { name: "편안함 3/5" })).toBeVisible();
  expect(screen.getByRole("img", { name: "끌림 2/5" })).toBeVisible();
  expect(screen.getByText("나 달 × 민지 해")).toBeVisible();
  expect(screen.queryByText(/Jupiter/)).toBeNull();
  limit = true;
  fireEvent.click(screen.getByRole("button", { name: "다른 사람과" }));
  const postsBefore = posts;
  fireEvent.click(await screen.findByRole("button", { name: /동생/ }));
  // 오늘 안 본 저장 상대를 누르면 요청 없이 바로 한도 안내(POSTSHIP S1).
  expect(screen.getByRole("status")).toHaveTextContent("오늘 무료 궁합은 다 봤어요.");
  expect(posts).toBe(postsBefore);
  // 오늘 무료를 쓴 날(freeUsed): 알약은 남은 0번, 오늘 안 본 상대의 주 버튼은 같은 한도만 되풀이하므로 처음부터 없다. 오늘 본 상대는 다시 볼 수 있다.
  expect(screen.getByText("오늘 무료 0번")).toBeVisible();
  expect(screen.queryByText("오늘 무료 1번")).toBeNull();
  expect(screen.queryByRole("button", { name: "동생와 보기" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /민지/ }));
  expect(screen.getByRole("button", { name: "민지와 보기" })).toBeVisible();
  // 일시 오류 값이 아니라 그날 쓴 기록 기준이라 한도 안내를 거쳐도 같은 상태가 남는다.
  fireEvent.click(screen.getByRole("button", { name: /다른 사람과 한 번 더/ }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("오늘 무료 궁합은 다 봤어요."));
  fireEvent.click(screen.getByRole("button", { name: /동생/ }));
  expect(screen.getByText("오늘 무료 0번")).toBeVisible();
  expect(screen.queryByRole("button", { name: "동생와 보기" })).toBeNull();
});

it("goes back from the match result to the picker with the browser back button (N7)", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/chemi/profile") return Response.json({ birth: { birthDate: "1995-05-05" }, partners: [{ id: "p1", nickname: "민지", birthDate: "1997-03-12" }] });
      return Response.json({ result: { connections: [{ mine: "Moon", theirs: "Sun", angle: 120, error: 1 }] } });
    }),
  );
  render(<MatchScreen locale="ko" character="changha" birthCopy={ko.myBirth as never} />);
  fireEvent.click(await screen.findByRole("button", { name: "민지와 보기" }));
  expect(await screen.findByRole("heading", { level: 1, name: "나 × 민지" })).toBeVisible();
  expect(window.history.state).toMatchObject({ starMatch: location.href });
  window.history.back();
  expect(await screen.findByRole("heading", { level: 1, name: "누구와 볼까요?" })).toBeVisible();
});

it("after today's free match, the new-person row says so and opens the limit instead of the input (N3)", async () => {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${path}`);
      if (path === "/api/chemi/profile") return Response.json({ birth: { birthDate: "1995-05-05" }, partners: [{ id: "p1", nickname: "민지", birthDate: "1997-03-12" }] });
      if (path === "/api/chemi/partners") return Response.json({ seenToday: ["p1"] });
      if (path.startsWith("/api/chemi/reminders")) return Response.json({ reminded: false });
      return Response.json({});
    }),
  );
  render(<MatchScreen locale="ko" character="changha" birthCopy={ko.myBirth as never} />);
  const more = await screen.findByRole("button", { name: /다른 사람과 한 번 더/ });
  expect(screen.getByText("오늘 무료 궁합은 다 봤어요. 내일 다시 볼 수 있어요.")).toBeVisible();
  fireEvent.click(more);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("오늘 무료 궁합은 다 봤어요."));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([]);
});

it("offers a tomorrow reminder on the daily-limit screen and posts it for star", async () => {
  const posted: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/chemi/profile") return Response.json({ birth: { birthDate: "1995-05-05" }, partners: [{ id: "p1", nickname: "민지", birthDate: "1997-03-12" }] });
      if (path.startsWith("/api/chemi/reminders")) {
        if (init?.method === "POST") { posted.push(JSON.parse(String(init.body))); return Response.json({ sendAt: "x" }); }
        return Response.json({ reminded: false });
      }
      return Response.json({ error: { code: "CHEMI_PAYMENT_REQUIRED" } }, { status: 402 });
    }),
  );
  render(<MatchScreen locale="ko" character="changha" birthCopy={ko.myBirth as never} />);
  fireEvent.click(await screen.findByRole("button", { name: "민지와 보기" }));
  expect(await screen.findByText("오늘 무료 궁합은 다 봤어요. 내일 다시 볼 수 있어요.")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "내일 알려 줘" }));
  expect(await screen.findByText("내일 알려 드릴게요")).toBeVisible();
  expect(posted).toEqual([{ kind: "tomorrow", content: "star" }]);
});

it("marks the partner already viewed today and says the new-person row is 'one more with someone else'", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/chemi/profile")
        return Response.json({ birth: { birthDate: "1995-05-05" }, partners: [{ id: "p1", nickname: "민지", birthDate: "1997-03-12" }, { id: "p2", nickname: "동생", birthDate: "2001-11-03" }] });
      if (path === "/api/chemi/partners") return Response.json({ seenToday: ["p1"] });
      return Response.json({ error: { code: "CHEMI_PAYMENT_REQUIRED" } }, { status: 402 });
    }),
  );
  render(<MatchScreen locale="ko" character="changha" birthCopy={ko.myBirth as never} />);
  expect(await screen.findByRole("button", { name: /민지.*오늘 봤어요 · 다시 보기 무료/ })).toBeVisible();
  expect(screen.getByRole("button", { name: /동생/ })).not.toHaveTextContent("오늘 봤어요");
  expect(screen.getByRole("button", { name: /다른 사람과 한 번 더/ })).toBeVisible();
});

it("keeps the plain new-entry row and no mark when nobody was viewed today", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/chemi/profile") return Response.json({ birth: { birthDate: "1995-05-05" }, partners: [{ id: "p1", nickname: "민지", birthDate: "1997-03-12" }] });
      if (path === "/api/chemi/partners") return Response.json({ seenToday: [] });
      return Response.json({});
    }),
  );
  render(<MatchScreen locale="ko" character="changha" birthCopy={ko.myBirth as never} />);
  expect(await screen.findByRole("button", { name: /민지.*1997/ })).not.toHaveTextContent("오늘 봤어요");
  expect(screen.getByRole("button", { name: /새로 입력/ })).toBeVisible();
});
