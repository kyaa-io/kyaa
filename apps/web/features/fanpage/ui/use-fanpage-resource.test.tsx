import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFanpageResource } from "./use-fanpage-resource";
let owner = "a";
let authenticated = true;
let unstableTokenIdentity = false;
const getAccessToken = vi.fn(async () => "token");
const session = { ready: true, pending: false, ownerId: null as string | null, generation: 0, error: null as string | null, retryTransition: vi.fn(async () => {}) };
vi.mock("@/features/auth/client/auth-fallback", () => ({ usePrivy: () => ({ ready: true, authenticated, user: { id: owner }, getAccessToken: unstableTokenIdentity ? () => getAccessToken() : getAccessToken }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => session }));
const parse = (value: unknown) => value as { name: string };
beforeEach(() => { owner = "a"; authenticated = true; unstableTokenIdentity = false; Object.assign(session, { ready: true, pending: false, ownerId: null, generation: 0, error: null }); session.retryTransition.mockClear(); getAccessToken.mockReset().mockResolvedValue("token"); vi.unstubAllGlobals(); });
afterEach(() => { vi.useRealTimers(); });

it("loads a post when AbortSignal.throwIfAborted is unavailable", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal.prototype, "throwIfAborted");
  delete (AbortSignal.prototype as { throwIfAborted?: unknown }).throwIfAborted;
  try {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ name: "post" }));
    vi.stubGlobal("fetch", fetcher);
    const { result } = renderHook(() => useFanpageResource("/post", parse, true));
    await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "post" } }));
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    if (descriptor) Object.defineProperty(AbortSignal.prototype, "throwIfAborted", descriptor);
  }
});

it("does not restart a fan lookup when the SDK returns a new token provider", async () => {
  unstableTokenIdentity = true;
  let release!: (value: Response) => void;
  const fetcher = vi.fn(() => new Promise<Response>((resolve) => { release = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(() => useFanpageResource("/fans", parse, true));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  rerender();
  await act(async () => { release(Response.json({ name: "fans" })); });
  expect(result.current.state).toEqual({ status: "ready", data: { name: "fans" } });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each(["token", "request", "body"])("recovers a stalled %s lookup and ignores the late response", async (stage) => {
  vi.useFakeTimers();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  if (stage === "token") getAccessToken.mockImplementationOnce(async () => { await pending; return "token"; });
  const fetcher = vi.fn().mockResolvedValue(Response.json({ name: "current" }));
  if (stage === "request") fetcher.mockImplementationOnce(async () => { await pending; return Response.json({ name: "stale" }); });
  if (stage === "body") fetcher.mockResolvedValueOnce({ ok: true, json: async () => { await pending; return { name: "stale" }; } });
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useFanpageResource("/fans", parse, true));
  await act(async () => { await vi.advanceTimersByTimeAsync(20_001); });
  expect(result.current.state.status).toBe("error");
  await act(async () => { result.current.retry(); });
  expect(result.current.state).toEqual({ status: "ready", data: { name: "current" } });
  await act(async () => { release(); });
  expect(result.current.state).toEqual({ status: "ready", data: { name: "current" } });
});
it("waits for the signed-in session instead of exposing an anonymous snapshot", async () => {
  Object.assign(session, { ready: false, pending: true, ownerId: "a", generation: 1 });
  const fetcher = vi.fn().mockResolvedValue(Response.json({ name: "owner-b" }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(() => useFanpageResource("/activity", parse));
  await act(async () => {});
  expect(result.current.state).toEqual({ status: "loading" });
  expect(fetcher).not.toHaveBeenCalled();
  expect(getAccessToken).not.toHaveBeenCalled();

  Object.assign(session, { ownerId: "b", generation: 2 });
  owner = "b";
  rerender();
  expect(fetcher).not.toHaveBeenCalled();
  Object.assign(session, { ready: true, pending: false });
  rerender();
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "owner-b" } }));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(getAccessToken).toHaveBeenCalledTimes(1);
});
it("surfaces a failed session transition and retries synchronization without anonymous reads", async () => {
  Object.assign(session, { ready: false, error: "SESSION_SYNCHRONIZATION_FAILED" });
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useFanpageResource("/activity", parse));
  expect(result.current.state).toEqual({ status: "error", code: "SESSION_SYNCHRONIZATION_FAILED" });
  act(() => result.current.retry());
  expect(session.retryTransition).toHaveBeenCalledTimes(1);
  expect(fetcher).not.toHaveBeenCalled();
});
it("keeps normal guest reads immediate without a ready app session", async () => {
  authenticated = false;
  Object.assign(session, { ready: false, pending: true });
  const fetcher = vi.fn().mockResolvedValue(Response.json({ name: "public" }));
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useFanpageResource("/activity", parse));
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "public" } }));
  expect(getAccessToken).not.toHaveBeenCalled();
});
it("starts an anonymous read before the signed-in session is ready and does not repeat it afterwards", async () => {
  Object.assign(session, { ready: false, pending: true });
  const fetcher = vi.fn().mockResolvedValue(Response.json({ name: "public" }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(() => useFanpageResource("/api/public/popular-posts", parse, true, true));
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "public" } }));
  expect(getAccessToken).not.toHaveBeenCalled();
  Object.assign(session, { ready: true, pending: false });
  rerender();
  await act(async () => {});
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(result.current.state).toEqual({ status: "ready", data: { name: "public" } });
});
it("clears a retained owner snapshot while session synchronization is pending", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ name: "private" }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(() => useFanpageResource("/activity", parse, true));
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  Object.assign(session, { ready: false, pending: true });
  rerender();
  expect(result.current.state).toEqual({ status: "loading" });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("keeps same-owner activity while refreshing, but clears data immediately on owner or URL change", async () => {
  let resolveRead!: (value: Response) => void;
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ name: "a" }))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { resolveRead = resolve; }))
    .mockResolvedValueOnce(Response.json({ name: "b" })).mockResolvedValueOnce(Response.json({ name: "other-page" }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(({ url }) => useFanpageResource(url, parse, true), { initialProps: { url: "/activity" } });
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "a" } }));
  act(() => result.current.retry());
  expect(result.current.state).toEqual({ status: "ready", data: { name: "a" } });
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  owner = "b"; rerender({ url: "/activity" });
  expect(result.current.state.status).toBe("loading");
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "b" } }));
  await act(async () => { resolveRead(Response.json({ name: "a-stale" })); });
  expect(result.current.state).toEqual({ status: "ready", data: { name: "b" } });
  rerender({ url: "/other" }); expect(result.current.state.status).toBe("loading");
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "other-page" } }));
});
it("preserves membership error details for default callers", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "MEMBERSHIP_REQUIRED" }, membershipCount: 400 }, { status: 403 })));
  const { result } = renderHook(() => useFanpageResource("/leaderboard", parse));
  await waitFor(() => expect(result.current.state).toEqual({ status: "error", code: "MEMBERSHIP_REQUIRED", membershipCount: 400 }));
});

it.each([401, 403, 404])("clears retained data when refresh revokes access with %s", async (status) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ name: "private" }))
    .mockResolvedValueOnce(Response.json({ error: { code: "ACCESS_REVOKED" } }, { status })));
  const { result } = renderHook(() => useFanpageResource("/post", parse, true));
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.state).toEqual({ status: "error", code: "ACCESS_REVOKED" }));
});

it("keeps the previous page in place while the next URL loads, then replaces it, only when asked", async () => {
  let release!: (response: Response) => void;
  const fetcher = vi.fn(async (url: string) => url === "/list?page=2" ? new Promise<Response>(done => { release = done; }) : Response.json({ name: url }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(({ url, hold }) => useFanpageResource(url, parse, true, false, hold), { initialProps: { url: "/list?page=1", hold: true } });
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "/list?page=1" } }));
  expect(result.current.pending).toBe(false);
  rerender({ url: "/list?page=2", hold: true });
  expect(result.current.state).toEqual({ status: "ready", data: { name: "/list?page=1" } });
  expect(result.current.pending).toBe(true);
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/list?page=2", expect.anything()));
  await act(async () => release(Response.json({ name: "/list?page=2" })));
  await waitFor(() => expect(result.current.state).toEqual({ status: "ready", data: { name: "/list?page=2" } }));
  expect(result.current.pending).toBe(false);
  rerender({ url: "/list?page=3", hold: false });
  expect(result.current.state).toEqual({ status: "loading" });
});

it("never holds a previous owner's page across a URL change", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url === "/list?page=2" ? new Promise<Response>(() => {}) : Response.json({ name: url })));
  const { result, rerender } = renderHook(({ url }) => useFanpageResource(url, parse, true, false, true), { initialProps: { url: "/list?page=1" } });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  owner = "b";
  rerender({ url: "/list?page=2" });
  expect(result.current.state).toEqual({ status: "loading" });
  expect(result.current.pending).toBe(false);
});

const busy = (seconds: string) => new Response(JSON.stringify({ error: { code: "HEAVY_READ_BUSY" } }), { status: 429, headers: { "content-type": "application/json", "retry-after": seconds } });

it("waits out a 429's Retry-After on the first load, keeps loading, and recovers with one shared read", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn().mockResolvedValueOnce(busy("3")).mockResolvedValue(Response.json({ name: "feed" }));
  vi.stubGlobal("fetch", fetcher);
  const a = renderHook(() => useFanpageResource("/api/celebrities/x/feed?limit=7", parse, true));
  const b = renderHook(() => useFanpageResource("/api/celebrities/x/feed?limit=7", parse, true));
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(a.result.current.state).toEqual({ status: "loading" });
  await act(async () => { await vi.advanceTimersByTimeAsync(2_999); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(b.result.current.state).toEqual({ status: "loading" });
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(a.result.current.state).toEqual({ status: "ready", data: { name: "feed" } });
  expect(b.result.current.state).toEqual({ status: "ready", data: { name: "feed" } });
});

it("shows the error when the read after Retry-After is limited again, without asking a third time", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn(async () => busy("2"));
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useFanpageResource("/api/celebrities/y/feed", parse, true));
  await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(result.current.state).toEqual({ status: "error", code: "HEAVY_READ_BUSY" });
  await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("keeps the list on screen when the read after Retry-After is limited again", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ name: "feed" })).mockImplementation(async () => busy("2"));
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useFanpageResource("/api/celebrities/k/feed", parse, true));
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(result.current.state).toEqual({ status: "ready", data: { name: "feed" } });
  await act(async () => { result.current.retry(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result.current.state).toEqual({ status: "ready", data: { name: "feed" } });
  expect(result.current.refreshFailed).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("waits out Retry-After again for a 429 that follows another failed read", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn().mockResolvedValueOnce(busy("2")).mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "UNAVAILABLE" } }), { status: 503 })).mockResolvedValueOnce(busy("2")).mockResolvedValue(Response.json({ name: "feed" }));
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useFanpageResource("/api/celebrities/z/feed", parse, true));
  await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(result.current.state.status).toBe("error");
  await act(async () => { result.current.retry(); });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result.current.state).toEqual({ status: "loading" });
  await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(result.current.state).toEqual({ status: "ready", data: { name: "feed" } });
});
