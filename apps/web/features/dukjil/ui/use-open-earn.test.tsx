import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ authenticated: true, ready: true, ownerKey: "fan:1", request: vi.fn(), celebrate: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({
  GROUP_WALLET_CHANGED_EVENT: "kyaa:group-wallet-changed",
  useGroupRequest: () => ({ request: state.request, authenticated: state.authenticated, ready: state.ready, ownerKey: state.ownerKey }),
}));
vi.mock("@/components/fan-ui/reward-celebration", () => ({ celebrateReward: state.celebrate }));
vi.mock("@/components/fan-ui/resource-cache", () => ({ invalidateAfterWrite: state.invalidate }));

import { OpenEarn, resetOpenEarnAsks, useOpenEarn } from "./use-open-earn";

const id = "a1000000-0000-4000-8000-000000000001", other = "a1000000-0000-4000-8000-000000000002";
const paid = { points: 1, stampId: null, capped: false, reason: null, replayed: false };
function Short({ item }: { item: string | undefined }) { useOpenEarn("short", item, "ko", 1000); return null; }
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const wallet = vi.fn();

beforeEach(() => {
  resetOpenEarnAsks(); Object.assign(state, { authenticated: true, ready: true, ownerKey: "fan:1" });
  state.request.mockReset().mockResolvedValue(paid); state.celebrate.mockReset(); state.invalidate.mockReset(); wallet.mockReset();
  window.addEventListener("kyaa:group-wallet-changed", wallet);
});
afterEach(() => { cleanup(); vi.useRealTimers(); window.removeEventListener("kyaa:group-wallet-changed", wallet); });

describe("useOpenEarn", () => {
  it("asks once for an opened post, then celebrates what was paid and refreshes my values", async () => {
    const view = render(<OpenEarn kind="home_notice" id={id} locale="ko" />);
    await flush();
    view.unmount();
    render(<OpenEarn kind="home_notice" id={id} locale="ko" />);
    await flush();
    expect(state.request.mock.calls).toEqual([["/api/me/dukjil/view-earn", { method: "POST", body: JSON.stringify({ kind: "home_notice", id }) }]]);
    expect(state.celebrate).toHaveBeenCalledExactlyOnceWith({ locale: "ko", points: 1 });
    expect(state.invalidate).toHaveBeenCalledExactlyOnceWith("/api/me/dukjil/view-earn");
    expect(wallet).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["already paid today", { ...paid, replayed: true }],
    ["daily limit", { points: 0, stampId: null, capped: true, reason: "POINT_CAP", replayed: false }],
    ["test account", { points: 0, stampId: null, capped: false, reason: "ACCOUNT_EXCLUDED", replayed: false }],
    ["unexpected answer", { ok: true }],
  ])("says nothing for %s", async (_label, answer) => {
    state.request.mockResolvedValue(answer);
    render(<OpenEarn kind="home_notice" id={id} locale="ko" />);
    await flush();
    expect([state.celebrate.mock.calls.length, state.invalidate.mock.calls.length, wallet.mock.calls.length]).toEqual([0, 0, 0]);
  });
  it.each([[{ authenticated: false }, id], [{ ready: false }, id], [{}, undefined]])("does not ask when %o (id %s)", async (patch, item) => {
    Object.assign(state, patch);
    vi.useFakeTimers();
    render(<Short item={item} />);
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(state.request).not.toHaveBeenCalled();
  });
  it("counts a short only after it stays a second: a swipe past it asks nothing", async () => {
    vi.useFakeTimers();
    const view = render(<Short item={id} />);
    await act(async () => { vi.advanceTimersByTime(900); });
    view.rerender(<Short item={other} />);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(state.request.mock.calls.map(([, init]) => JSON.parse(init.body).id)).toEqual([other]);
  });
  it("asks again on the next open when the request failed", async () => {
    state.request.mockRejectedValueOnce(new Error("offline"));
    const view = render(<OpenEarn kind="home_notice" id={id} locale="ko" />);
    await flush();
    view.unmount();
    render(<OpenEarn kind="home_notice" id={id} locale="ko" />);
    await flush();
    expect(state.request).toHaveBeenCalledTimes(2);
  });
});
