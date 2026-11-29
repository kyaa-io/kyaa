// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/features/group-social/profile-modal", () => ({ ProfileModal: () => null }));
const resource = vi.fn();
vi.mock("./use-ranking-resource", () => ({ useRankingResource: (...args: unknown[]) => resource(...args) }));
import { FanRankBoard } from "./fan-rank-board";
import type { PageRanking } from "../domain/types";

const ready: PageRanking = {
  metric: "dukjil", period: "week", periodStart: "2026-11-23", computedAt: "2026-11-28T09:00:00Z", total: 25,
  rows: [
    { rank: 1, score: 56, nickname: "하루", characterId: "star-pink", isMe: false, badge: { lastWeekRank: 1, weekStreak: 1, monthBest: false } },
    { rank: 2, score: 50, nickname: "봄이", characterId: "star-pink", isMe: false },
    { rank: 3, score: 48, nickname: "노을", characterId: "star-pink", isMe: true },
  ],
  me: { rank: 3, score: 48, inTop: true, ranks: { attendance: 1, proof: 4 }, above: { nickname: "봄이", gap: 2 } },
};

beforeEach(() => resource.mockReset());

describe("fan rank board", () => {
  it("asks for the seven-day dukjil board of the page", () => {
    resource.mockReturnValue({ state: { status: "loading" }, retry: vi.fn() });
    render(<FanRankBoard locale="ko" slug="star one" />);
    expect(resource.mock.calls[0][0]).toBe("/api/pages/star%20one/rankings?metric=dukjil&period=week");
  });

  it("puts my place first: rank among the page's fans, points, the gap to the fan above and my rank per branch", () => {
    resource.mockReturnValue({ state: { status: "ready", data: ready }, retry: vi.fn() });
    render(<FanRankBoard locale="ko" slug="star" />);
    expect(screen.getByText(/^최근 7일/).textContent).toContain("기준");
    expect(screen.getByText("25명 중 3위 · 48점")).toBeTruthy();
    expect(screen.getByText("바로 위 봄이님까지 2점")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "갈래별 내 순위" }));
    expect(screen.getByText("출석")).toBeTruthy();
    expect(screen.getByText("인증")).toBeTruthy();
    expect(screen.queryByText("퍼뜨리기")).toBeNull();
    expect(screen.getByText("지난주 TOP 3")).toBeTruthy();
  });

  it("leaves the gap line out when I am level with the fan above, and shows the empty list", () => {
    resource.mockReturnValue({ state: { status: "ready", data: { ...ready, rows: [], me: { rank: 3, score: 48, inTop: true, above: { nickname: "봄이", gap: 0 } } } }, retry: vi.fn() });
    render(<FanRankBoard locale="ko" slug="star" />);
    expect(screen.queryByText(/바로 위/)).toBeNull();
    expect(screen.getByText("아직 순위가 없어요")).toBeTruthy();
  });

  it("says when the ranking opens below 100 fans, and offers a retry on failure", () => {
    resource.mockReturnValue({ state: { status: "ready", data: { ...ready, rows: [], me: null, available: false } }, retry: vi.fn() });
    const view = render(<FanRankBoard locale="ko" slug="star" />);
    expect(screen.getByText("활동한 팬 100명부터 랭킹이 열려요.")).toBeTruthy();
    view.unmount();
    const retry = vi.fn();
    resource.mockReturnValue({ state: { status: "error" }, retry });
    render(<FanRankBoard locale="ko" slug="star" />);
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(retry).toHaveBeenCalled();
  });
});
