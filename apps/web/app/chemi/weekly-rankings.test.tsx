import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { home as copy } from "@/features/chemi/i18n/locales/ko/chemi.json";
import { clearResources } from "@/components/fan-ui/resource-cache";
import { WeeklyRankings } from "./weekly-rankings";

const auth = vi.hoisted(() => ({ ready: true, authenticated: true, user: { id: "fan" } as { id: string } | undefined, getAccessToken: async () => "token" }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth }));

const ranking = (nickname: string) => ({ ranking: [{ place: 1, nickname, ticks: 0, score: 120, isMe: false }], players: { total: 3, week: 1 } });
const answer = (mode: string, nickname = "별") => Response.json(ranking(`${mode}-${nickname}`));
const show = () => render(<WeeklyRankings copy={copy} locale="ko" matchAvailable />);

afterEach(() => {
  cleanup();
  clearResources();
  vi.unstubAllGlobals();
  auth.authenticated = true;
  auth.user = { id: "fan" };
});

it("reads each game's ranking once and reuses it when the play tab is mounted again", async () => {
  const fetcher = vi.fn(async (url: string) => answer(new URL(url, "http://x").searchParams.get("game")!));
  vi.stubGlobal("fetch", fetcher);
  const first = show();
  expect(await screen.findByText("match-별")).toBeTruthy();
  expect(await screen.findByText("run-별")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(2);
  first.unmount();
  show();
  // 저장소의 값으로 첫 그림부터 채워지고 서버에는 다시 가지 않는다.
  expect(screen.getByText("match-별")).toBeTruthy();
  expect(screen.getByText("run-별")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("reads again after a write cleared the store, and never shows another account's rows", async () => {
  const fetcher = vi.fn(async (url: string) => answer(new URL(url, "http://x").searchParams.get("game")!, String(fetcher.mock.calls.length)));
  vi.stubGlobal("fetch", fetcher);
  const first = show();
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  first.unmount();
  clearResources();
  show();
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
  cleanup();
  auth.user = { id: "other" };
  show();
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(6));
});

it("retries only the ranking that failed", async () => {
  let failMatch = true;
  const fetcher = vi.fn(async (url: string) => {
    const mode = new URL(url, "http://x").searchParams.get("game")!;
    return mode === "match" && failMatch ? new Response("", { status: 503 }) : answer(mode);
  });
  vi.stubGlobal("fetch", fetcher);
  show();
  expect(await screen.findByText("run-별")).toBeTruthy();
  failMatch = false;
  fireEvent.click(await screen.findByRole("button", { name: /다시/ }));
  expect(await screen.findByText("match-별")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(3);
});
