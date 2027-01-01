// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/features/groups/ui/use-group-resource", () => ({ useGroupRequest: () => ({ request, ready: true, authenticated: true, ownerKey: "owner" }) }));
vi.mock("./daily-release", () => ({ useDailyCreatorInput: () => true }));
import { useMyPosts } from "./use-my-posts";

afterEach(() => { cleanup(); request.mockReset(); });

const answer = (pending: number) => ({ creator: { slug: "elina", name: "엘리나", image: "/a.jpg" }, counts: { pending, empty: 0, done: 5 - pending }, posts: [] });

describe("useMyPosts", () => {
  it("drops an earlier read that answers after a later one", async () => {
    const waiting: ((value: unknown) => void)[] = [];
    request.mockImplementation(() => new Promise(resolve => waiting.push(resolve)));
    const { result } = renderHook(() => useMyPosts("ko"));
    // The sheet opened (second read), then a save read again (third).
    act(() => { void result.current.reload(); void result.current.reload(); });
    await act(async () => { waiting[2](answer(4)); });
    await act(async () => { waiting[1](answer(5)); waiting[0](answer(5)); });
    expect(result.current.data).toMatchObject({ counts: { pending: 4 } });
  });
});
