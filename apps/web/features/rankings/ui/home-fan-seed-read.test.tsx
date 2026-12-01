import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearResources } from "@/components/fan-ui/resource-cache";
import { AUTH_READY_DEADLINE_MS, resetAuthReadyDeadlineForTest } from "@/features/auth/client/public-read-auth";
import type { RankingSeed } from "../domain/ranking-url";
import { useRankingResource } from "./use-ranking-resource";

const auth = vi.hoisted(() => ({ ready: false, authenticated: false, userId: null as string | null }));
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ ready: auth.ready, authenticated: auth.authenticated, user: auth.userId ? { id: auth.userId } : null, getAccessToken: async () => auth.userId ? "token" : null }),
}));

const URL_ALL = "/api/rankings/home?kind=fans&metric=stamps&locale=ko&limit=10";
const parse = (value: unknown) => value as { names: string[] };
const guestList = { names: ["blocked fan", "other"] };
// A fresh object per test: a seed is used once.
const seedFor = (owner = "me"): RankingSeed => ({ owner, url: URL_ALL, body: { names: ["other"] } });
const fetcher = vi.fn();

function signIn(state: "waiting" | "out" | string) {
  auth.ready = state !== "waiting";
  auth.authenticated = state !== "waiting" && state !== "out";
  auth.userId = auth.authenticated ? state : null;
}
function render(seed: RankingSeed | null, holdGuestRead = true, url = URL_ALL) {
  const seen: (string[] | string)[] = [];
  const hook = renderHook(({ at }) => {
    const result = useRankingResource(at, parse, { seed, holdGuestRead });
    seen.push(result.state.status === "ready" ? result.state.data.names : result.state.status);
    return result;
  }, { initialProps: { at: url } });
  const names = () => hook.result.current.state.status === "ready" ? hook.result.current.state.data.names : hook.result.current.state.status;
  return { hook, names, seen };
}

beforeEach(() => {
  signIn("waiting");
  clearResources();
  resetAuthReadyDeadlineForTest();
  fetcher.mockReset().mockImplementation(async (_url: string, init?: { headers?: Record<string, string> }) => new Response(JSON.stringify(init?.headers ? { names: ["other", "fresh"] } : guestList)));
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

// A real page starts with no write. Tests share one module, so the reset between them also restarts that count; writeForTest is a write.
vi.mock("@/components/fan-ui/resource-cache", async (original) => {
  const real = await original<typeof import("@/components/fan-ui/resource-cache")>();
  let base = 0;
  return { ...real, resourceEpoch: () => real.resourceEpoch() - base, clearResources: () => { real.clearResources(); base = real.resourceEpoch(); }, writeForTest: () => real.clearResources() };
});
const write = async () => ((await import("@/components/fan-ui/resource-cache")) as unknown as { writeForTest(): void }).writeForTest();

describe("the server-read home fan list", () => {
  it("is in the server's HTML", () => {
    const seed = seedFor();
    function Probe() { const { state } = useRankingResource(URL_ALL, parse, { seed, holdGuestRead: true }); return <p>{state.status === "ready" ? state.data.names.join(",") : state.status}</p>; }
    expect(renderToString(<Probe />)).toContain("other");
  });

  it("stays for the same member without asking again", async () => {
    const { hook, names } = render(seedFor());
    expect(names()).toEqual(["other"]);
    signIn("me");
    await act(async () => { hook.rerender({ at: URL_ALL }); });
    expect(names()).toEqual(["other"]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("stays through a slow sign-in: the signed-out list is not asked for after the wait", async () => {
    vi.useFakeTimers();
    const { names, seen } = render(seedFor());
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTH_READY_DEADLINE_MS + 1_000); });
    expect(names()).toEqual(["other"]);
    expect(fetcher).not.toHaveBeenCalled();
    expect(seen.flat()).not.toContain("blocked fan");
  });

  it("is dropped for another member, whose own read follows", async () => {
    const { hook, seen } = render(seedFor("someone-else"));
    signIn("me");
    const before = seen.length;
    await act(async () => { hook.rerender({ at: URL_ALL }); });
    await waitFor(() => expect(hook.result.current.state).toEqual({ status: "ready", data: { names: ["other", "fresh"] } }));
    // Once sign-in named another member, no frame shows the other member's rows.
    expect(seen.slice(before)[0]).toBe("loading");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("is dropped when sign-in answers signed out, and the signed-out list is read then", async () => {
    const { hook, names } = render(seedFor());
    signIn("out");
    await act(async () => { hook.rerender({ at: URL_ALL }); });
    await waitFor(() => expect(names()).toEqual(guestList.names));
  });

  it("is not used after a write, such as a block, in this page", async () => {
    await write();
    const { names } = render(seedFor());
    expect(names()).toBe("loading");
  });

  it("is used once: a later list for the same address does not bring it back", async () => {
    const seed = seedFor();
    signIn("me");
    const first = render(seed);
    await act(async () => {});
    expect(first.names()).toEqual(["other"]);
    first.hook.unmount();
    clearResources();
    const second = render(seed);
    expect(second.names()).toBe("loading");
    await waitFor(() => expect(second.names()).toEqual(["other", "fresh"]));
  });

  it("belongs to one address only", () => {
    const { names } = render(seedFor(), true, `${URL_ALL}&period=day`);
    expect(names()).toBe("loading");
  });

  it("without a server list, a request with a sign-in cookie still never shows the signed-out list before sign-in answers", async () => {
    vi.useFakeTimers();
    const { names, hook } = render(null, true);
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTH_READY_DEADLINE_MS + 1_000); });
    expect(names()).toBe("loading");
    expect(fetcher).not.toHaveBeenCalled();
    vi.useRealTimers();
    signIn("me");
    await act(async () => { hook.rerender({ at: URL_ALL }); });
    await waitFor(() => expect(names()).toEqual(["other", "fresh"]));
  });

  it("without a sign-in cookie keeps the old fallback to the signed-out list", async () => {
    vi.useFakeTimers();
    render(null, false);
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTH_READY_DEADLINE_MS + 1_000); });
    expect(fetcher).toHaveBeenCalledWith(URL_ALL, expect.objectContaining({ headers: undefined }));
  });
});
