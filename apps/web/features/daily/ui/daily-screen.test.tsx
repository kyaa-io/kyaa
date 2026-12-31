// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
const answer = vi.hoisted(() => ({ state: { status: "ready", data: { posts: [], creators: [], nextCursor: null } as { posts: []; creators: []; nextCursor: null; total?: number } }, retry: () => {} }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: (url: string) => { read(url); return answer; } }));
vi.mock("./daily-post", () => ({ DailyPostItem: () => null }));
import { DailyScreen } from "./daily-screen";

afterEach(() => { cleanup(); read.mockReset(); });

describe("DailyScreen", () => {
  it("says what the tab is and offers the kinds, without one the posts do not have", () => {
    render(<DailyScreen locale="ko" creator={null} category={null} />);
    expect(screen.getByRole("heading", { level: 2, name: "최애의 일상이 궁금해? 💗" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "분류" })).getAllByRole("link").map(link => link.textContent)).toEqual(["전체", "장소", "패션", "뷰티", "푸드"]);
  });
  it("filters by creator and kind together, and each filter keeps the other", () => {
    render(<DailyScreen locale="ko" creator="yuna" category="place" />);
    expect(read).toHaveBeenCalledWith("/api/daily?locale=ko&creator=yuna&category=place&total=1");
    const kinds = within(screen.getByRole("navigation", { name: "분류" }));
    expect(kinds.getByRole("link", { name: "장소" })).toHaveAttribute("aria-current", "page");
    expect(kinds.getByRole("link", { name: "뷰티" })).toHaveAttribute("href", "/daily?creator=yuna&category=beauty&locale=ko");
    expect(screen.getByRole("link", { name: "전체 보기" })).toHaveAttribute("href", "/daily?locale=ko");
  });
  it("says how many posts a chosen kind has, 0 too, and nothing for 전체", () => {
    answer.state.data = { posts: [], creators: [], nextCursor: null, total: 0 };
    const view = render(<DailyScreen locale="ko" creator={null} category="food" />);
    const count = () => view.container.querySelector("[data-daily-count]")!;
    expect(count()).toHaveTextContent("게시물 0");
    view.rerender(<DailyScreen locale="ko" creator={null} category={null} />);
    expect(count()).toBeEmptyDOMElement();
    delete answer.state.data.total;
  });
});
