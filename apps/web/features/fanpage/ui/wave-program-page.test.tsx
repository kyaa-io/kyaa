import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ standing: "guest" as string, news: vi.fn(), space: vi.fn(), intro: [] as (string | null)[] }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: state.standing !== "guest" }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true }) }));
vi.mock("./use-community-resource", () => ({ useCommunityResource: (url: string | null) => { state.intro.push(url); return { state: { status: "loading" }, retry: vi.fn() }; } }));
vi.mock("./use-fanpage-resource", () => ({ useFanpageResource: () => ({ state: { status: "ready", data: { stamps: [] } }, retry: vi.fn() }) }));
vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: ({ children }: { children: ReactNode }) => children, FanContentContainer: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/features/fan-posts/ui/fan-post-feed", () => ({ FanPostFeed: () => <p>feed</p> }));
vi.mock("./notice-comments", () => ({ NoticeComments: () => <p>comments</p> }));
vi.mock("@/features/wave-volunteer/ui/wave-meeting-parts", () => ({
  useWaveStanding: () => state.standing,
  HomeNoticeRow: (props: { notice: { title: string } }) => { state.news(props); return <p>{props.notice.title}</p>; },
  ParticipantSpace: (props: { rows: { key: string; label: string; destination: string }[] }) => { state.space(props); return <ul>{props.rows.map(row => <li key={row.key}>{row.label}</li>)}</ul>; },
}));
import { WaveProgramPage } from "./wave-programs";
import { waveProgramHref } from "../domain/wave-programs";
const pdNotice = { slug: "kyaa-wave-na-pd-video-1117", title: "나영석 PD님이 직접 전하는 팬덤과 콘텐츠의 비밀은? 👀", publishedAt: "2026-11-26T00:00:00+09:00", likeCount: 14, commentCount: 22, thumbnail: null };
afterEach(() => { cleanup(); state.standing = "guest"; state.news.mockClear(); state.space.mockClear(); state.intro = []; });
describe("Wave program page (Figma 58:665 ⑤)", () => {
  it("shows the title, date and place, the program's own notice and the locked participant space to a guest, without the participant sections", () => {
    render(<WaveProgramPage locale="ko" program="live-insight" notice={pdNotice} />);
    expect(screen.getByRole("heading", { level: 1, name: /Kyaa LIVE Insight with 나영석 PD님/ })).toBeTruthy();
    expect(screen.getByText(/용산 드래곤힐로지/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "1회 (엔터테크)" })).toHaveAttribute("href", "/kyaa-wave-fanpage?round=1&locale=ko");
    expect(screen.getByRole("heading", { name: "안내" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "참가자 공간" })).toBeTruthy();
    expect(state.news).toHaveBeenCalledWith(expect.objectContaining({ notice: pdNotice, locale: "ko" }));
    expect(state.intro.every(url => url === null)).toBe(true);
    const href = waveProgramHref("live-insight", "ko");
    expect(state.space.mock.calls[0]![0].rows).toEqual([
      { key: "posts", label: "참가자 글", destination: `${href}#wave-program-posts` },
      { key: "comments", label: "댓글", destination: `${href}#wave-program-comments` },
      { key: "stamps", label: "참여 스탬프", destination: `${href}#wave-program-stamps` },
    ]);
    expect(screen.queryByText("feed")).toBeNull();
    expect(screen.queryByText("comments")).toBeNull();
    expect(document.getElementById("wave-program-stamps")).toBeNull();
  });
  it.each(["visitor", "unknown"])("keeps the participant sections out for a signed-in %s reader", standing => {
    state.standing = standing;
    render(<WaveProgramPage locale="ko" program="wave-quiz" />);
    expect(screen.queryByText("feed")).toBeNull();
    expect(document.getElementById("wave-program-posts")).toBeNull();
    expect(screen.queryByRole("heading", { name: "안내" })).toBeNull();
  });
  it("keeps the posts, comments and stamp of a checked-in participant below, at the anchors the space opens", () => {
    state.standing = "joined";
    render(<WaveProgramPage locale="ko" program="live-insight" />);
    expect(document.getElementById("wave-program-posts")).toHaveTextContent("feed");
    expect(document.getElementById("wave-program-comments")).toHaveTextContent("comments");
    expect(document.getElementById("wave-program-stamps")?.querySelector("[aria-label='프로그램 참여 스탬프']")).toBeTruthy();
    expect(state.intro).toContain("/api/celebrities/kyaa-wave-fanpage/notices/live-insight?locale=ko");
  });
});
