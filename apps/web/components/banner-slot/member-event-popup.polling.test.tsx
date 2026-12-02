import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/groups" }));
vi.mock("@/components/locale-provider", () => ({ useAppLocale: () => ({ locale: "ko" }) }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({
  useGroupRequest: () => ({ ready: true, authenticated: true, ownerKey: "member-1:0", request: state.request }),
}));
vi.mock("@/features/groups/ui/page-notice-modal", () => ({ pageNoticeBlocked: () => false, PageNoticeDialog: () => null }));
import { MemberEventPopup } from "./member-event-popup";

const slotReads = () => state.request.mock.calls.filter(([url]) => String(url).startsWith("/api/public/banner-slots")).length;
const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
let hidden = false;

beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => hidden ? "hidden" : "visible");
  state.request.mockReset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

it("looks for a new popup once a minute, and not at all while the tab is hidden", async () => {
  state.request.mockResolvedValue({ slots: {} });
  render(<MemberEventPopup />);
  await tick(10);
  expect(slotReads()).toBe(1);
  await tick(59_000);
  expect(slotReads()).toBe(1);
  await tick(1_000);
  expect(slotReads()).toBe(2);
  hidden = true;
  await tick(60_000);
  expect(slotReads()).toBe(3);
  await tick(600_000);
  expect(slotReads()).toBe(3);
  hidden = false;
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await tick(10);
  expect(slotReads()).toBe(4);
});

it("asks a failing server after 30 s, 60 s and then every 120 s", async () => {
  state.request.mockRejectedValue(new Error("503"));
  render(<MemberEventPopup />);
  await tick(10);
  const at: number[] = [];
  for (let second = 1; second <= 400; second += 1) { await tick(1_000); if (slotReads() > at.length + 1) at.push(second); }
  expect(at).toEqual([30, 90, 210, 330]);
});
