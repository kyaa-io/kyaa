import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: { ready: true, authenticated: false } as { ready: boolean; authenticated: boolean },
  participation: { status: "loading" } as { status: string; data?: unknown },
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => mocks.auth }));
vi.mock("@/features/fanpage/ui/use-fanpage-resource", () => ({ useFanpageResource: () => ({ state: mocks.participation, retry: vi.fn() }) }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: () => ({ state: { status: "loading" }, retry: vi.fn() }) }));
vi.mock("@/components/login-href", () => ({ fanLoginHref: (_locale: string, returnTo: string) => `/login?returnTo=${encodeURIComponent(returnTo)}` }));

import { MeetingTabs, ParticipantSpace, useWaveStanding } from "./wave-meeting-parts";

function Standing({ enabled }: { enabled?: boolean }) { return <p>{useWaveStanding(enabled)}</p>; }

afterEach(() => { cleanup(); mocks.auth = { ready: true, authenticated: false }; mocks.participation = { status: "loading" }; });
const joined = () => { mocks.auth = { ready: true, authenticated: true }; mocks.participation = { status: "ready", data: { participation: { displayName: "a" } } }; };

describe("wave standing (brand home fan stories: the fans lane is for participants only)", () => {
  it("is not joined for a guest or for a signed-in reader who has not checked in", () => {
    const { rerender } = render(<Standing />);
    expect(screen.getByText("guest")).toBeTruthy();
    mocks.auth = { ready: true, authenticated: true }; mocks.participation = { status: "ready", data: { participation: null } };
    rerender(<Standing />);
    expect(screen.getByText("visitor")).toBeTruthy();
  });
  it("is joined for a checked-in participant, and never on a page that is not kyaa wave", () => {
    joined();
    const { rerender } = render(<Standing />);
    expect(screen.getByText("joined")).toBeTruthy();
    rerender(<Standing enabled={false} />);
    expect(screen.queryByText("joined")).toBeNull();
  });
});

describe("meeting tabs", () => {
  it("lists every public section of round 1 to a guest, a non-participant and a participant alike", () => {
    const all = ["정보", "사진", "함께하는 사람", "소식", "댓글"];
    const { rerender } = render(<MeetingTabs round={1} locale="ko" />);
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(all);
    mocks.auth = { ready: true, authenticated: true }; mocks.participation = { status: "ready", data: { participation: null } };
    rerender(<MeetingTabs round={1} locale="ko" />);
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(all);
    joined();
    rerender(<MeetingTabs round={1} locale="ko" />);
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(all);
  });
  it("keeps round 2's tabs", () => {
    render(<MeetingTabs round={2} locale="ko" />);
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(["정보", "함께하는 사람", "소식", "댓글"]);
  });
});

describe("participant space", () => {
  it("locks every round-1 row for a guest and sends them to log in", () => {
    render(<ParticipantSpace round={1} locale="ko" />);
    const rows = screen.getAllByRole("link");
    expect(rows).toHaveLength(5);
    expect(rows.every(row => row.getAttribute("href")?.startsWith("/login"))).toBe(true);
    expect(rows.every(row => row.getAttribute("aria-label")?.endsWith("잠김"))).toBe(true);
  });
  it("opens the rows for a participant", () => {
    joined();
    render(<ParticipantSpace round={1} locale="ko" />);
    const rows = screen.getAllByRole("link");
    expect(rows.map(row => row.getAttribute("aria-label"))).toEqual(["자기소개", "친구", "Live 방송", "응모", "덕질 진행"]);
    expect(rows.every(row => row.getAttribute("href")?.startsWith("/kyaa-wave-fanpage"))).toBe(true);
  });
  it("sends a signed-in reader who has not checked in to the check-in", () => {
    mocks.auth = { ready: true, authenticated: true }; mocks.participation = { status: "ready", data: { participation: null } };
    render(<ParticipantSpace round={1} locale="ko" />);
    expect(screen.getAllByRole("link").every(row => row.getAttribute("href")?.startsWith("/connect/kyaa-wave/participate"))).toBe(true);
  });
  it("is one locked row on round 2, a link only for guests", () => {
    const { unmount } = render(<ParticipantSpace round={2} locale="ko" />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    unmount();
    joined();
    render(<ParticipantSpace round={2} locale="ko" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByLabelText("참가자 공간, 잠김")).toBeTruthy();
  });
});
