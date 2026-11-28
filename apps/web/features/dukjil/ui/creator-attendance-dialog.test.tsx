import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const active = { version: 1, rules: { checkin: { points: 2, streakBonus: 10, streakEvery: 7, stamp: "daily_checkin" } }, missionBook: {} };
const h = vi.hoisted(() => ({ post: vi.fn(), auth: true, catalog: undefined as unknown, today: undefined as unknown, failure: undefined as unknown }));
vi.mock("@/features/groups/ui/use-group-resource", () => {
  class GroupRequestError extends Error { constructor(public status: number, public code?: string) { super(code); } }
  const request = (url: string, init?: { method?: string }) => url.includes("/api/dukjil/catalog") ? (h.catalog instanceof Error ? Promise.reject(h.catalog) : Promise.resolve(h.catalog)) : h.post(url, init);
  return {
    GroupRequestError,
    useGroupRequest: () => ({ request, authenticated: h.auth, ready: true, ownerKey: "u" }),
    useGroupResource: (url: string | null) => ({ data: url ? h.today : undefined, failure: h.failure, loading: false, retry: vi.fn() }),
  };
});
vi.mock("./stamp-slam", () => ({ celebrateStamp: vi.fn() }));
import { GroupRequestError } from "@/features/groups/ui/use-group-resource";
import { celebrateStamp } from "./stamp-slam";
import { DukjilProvider, resetDukjilCatalogCache } from "./dukjil-provider";
import { CreatorAttendanceDialog } from "./creator-attendance-dialog";

const today = (attendance: unknown, hasPassport: boolean | null = true) => ({ kstDate: "2026-11-05", policyActive: true, totalPoints: 0, actions: {}, attendance, hasPassport });
const open = { attendedToday: false, streak: 0, nextBonusIn: 7 };
const ui = (hasPassport?: boolean) => render(<DukjilProvider slug="aespa" locale="ko" hasPassport={hasPassport}><CreatorAttendanceDialog open onClose={() => {}} reviewHref="/aespa/passport" /></DukjilProvider>);

beforeEach(() => { window.localStorage.clear(); resetDukjilCatalogCache(); h.post.mockReset(); h.auth = true; h.catalog = active; h.today = today(open); h.failure = undefined; });

it("claims with the catalog number and settles to done", async () => {
  h.post.mockResolvedValue({ points: 2, streak: 1, bonusPoints: 0, stampId: "3f2b8a52-6c1d-4e7a-9b0a-1d2c3e4f5a6b", attendanceDate: "2026-11-05", replayed: false });
  ui(true);
  fireEvent.click(await screen.findByRole("button", { name: /2/ }));
  await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
  expect(h.post.mock.calls[0][0]).toBe("/api/me/attendance/aespa");
});
it("shows the already-attended state from the server", async () => {
  h.today = today({ attendedToday: true, streak: 3, nextBonusIn: 4 });
  ui(true);
  expect(await screen.findByRole("status")).toBeInTheDocument();
});
it("does not offer a claim while today is still unknown", async () => {
  h.today = undefined;
  ui(true);
  const button = await screen.findByRole("button", { name: /2/ });
  expect(button).toBeDisabled();
  expect(h.post).not.toHaveBeenCalled();
});
it("sends a passport-less fan to the review instead of a claim button", async () => {
  h.today = today(open, false);
  ui();
  expect(await screen.findByRole("link", { name: /.+/ })).toHaveAttribute("href", "/aespa/passport");
  expect(screen.queryByRole("button", { name: /\d+P/ })).toBeNull();
});
it.each(["DUKJIL_DAILY_LIMIT", "POLICY_INACTIVE", "DUKJIL_UNAVAILABLE"])("maps %s to an alert", async code => {
  h.post.mockRejectedValue(new GroupRequestError(429, code));
  ui(true);
  fireEvent.click(await screen.findByRole("button", { name: /2/ }));
  await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
});
it("shows a load error when today fails the schema or the request", async () => {
  h.today = undefined;
  h.failure = new GroupRequestError(503, "X");
  ui(true);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
});
it("asks to log in when signed out", async () => {
  h.auth = false;
  ui();
  await waitFor(() => expect(screen.getAllByRole("link").some(l => l.getAttribute("href")?.startsWith("/login"))).toBe(true));
});
it.each([
  ["an empty catalog", { version: null, rules: {}, missionBook: null }],
  ["a failed catalog", new Error("down")],
])("renders nothing for %s", async (_name, catalog) => {
  h.catalog = catalog;
  const { container } = ui(true);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(container.textContent).toBe("");
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("renders nothing when today says the policy is inactive", async () => {
  h.today = { kstDate: "2026-11-05", policyActive: false };
  ui(true);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("never prints the legacy fixed wording (10P check-in, 20P weekly bonus) under an active policy", async () => {
  ui(true);
  await screen.findByRole("dialog");
  expect(document.body.textContent).not.toMatch(/출석하고 10P|7일 연속 출석마다 20P|20P 추가/);
  expect(document.body.textContent).toContain("+12"); // the catalog's check-in plus its streakBonus, not the fixed legacy line
});

it("draws seven stamp places with one daily and one bonus reward row, and the matching claim on the bonus day", async () => {
  h.today = today({ attendedToday: false, streak: 6, nextBonusIn: 1 });
  ui(true);
  await screen.findByRole("dialog");
  const days = screen.getAllByRole("listitem");
  expect(days.length).toBe(7);
  expect(days[0].querySelector("img")).toHaveAttribute("src", "/images/stamps/ink-v1/daily-checkin.webp");
  expect(screen.getByText("매일 출석").parentElement).toHaveTextContent("+2");
  expect(screen.getByText("7일째 보너스").parentElement).toHaveTextContent("+12");
  expect(days[6]).toHaveAttribute("data-state", "today");
  expect(days[0]).toHaveAttribute("data-state", "done");
  expect(screen.getByRole("button", { name: /12P/ })).toBeInTheDocument();
});
it("names the page in every language", async () => {
  render(<DukjilProvider slug="aespa" locale="en"><CreatorAttendanceDialog open onClose={() => {}} reviewHref="/x" pageName="Elina" /></DukjilProvider>);
  expect(await screen.findByRole("heading", { name: "Elina check-in" })).toBeInTheDocument();
});
it("does not play the press for an attendance that was already done", async () => {
  h.today = today({ attendedToday: true, streak: 3, nextBonusIn: 4 });
  const { container } = ui(true);
  await screen.findByRole("status");
  expect(document.querySelector("[data-stamp-press=stamped]")).toBeInTheDocument();
  expect(container.querySelector("[data-stamp-press=press]")).toBeNull();
});
it("keeps the numbers to what the catalog says on an empty rule", async () => {
  h.catalog = { version: 1, rules: { checkin: { streakEvery: 7 } }, missionBook: {} };
  ui(true);
  await screen.findByRole("dialog");
  expect(screen.getAllByRole("listitem")[0].textContent).not.toMatch(/\+/);
});

it("shows the server's total once on the bonus day: the celebration and the done line both use 12, not 12 + 10", async () => {
  h.today = today({ attendedToday: false, streak: 6, nextBonusIn: 1 });
  h.post.mockResolvedValue({ points: 12, streak: 7, bonusPoints: 10, stampId: "3f2b8a52-6c1d-4e7a-9b0a-1d2c3e4f5a6b", attendanceDate: "2026-11-05", replayed: false });
  ui(true);
  fireEvent.click(await screen.findByRole("button", { name: /12P/ }));
  const done = await screen.findByRole("status");
  expect(done).toHaveTextContent("+12");
  expect(done.textContent).not.toMatch(/22/);
  expect(celebrateStamp).toHaveBeenCalledWith(expect.objectContaining({ points: 12, stamps: 1 }));
});

const heading = () => screen.getByRole("heading", { level: 3 });
it("title 1/3: someone who never attended gets the first-stamp title", async () => {
  ui(true);
  await screen.findByRole("dialog");
  expect(heading()).toHaveTextContent("오늘 첫 스탬프를 찍어요");
});
it("title 2/3: a running streak keeps the streak title", async () => {
  h.today = today({ attendedToday: false, streak: 3, nextBonusIn: 4 });
  window.localStorage.setItem("kyaa:attendance-seen:u:aespa", "2026-11-04");
  ui(true);
  await screen.findByRole("dialog");
  expect(heading()).toHaveTextContent("연속 3일");
});
it("title 3/3: streak back at 0 after attending before says to pick it up again from today", async () => {
  window.localStorage.setItem("kyaa:attendance-seen:u:aespa", "2026-11-02");
  ui(true);
  await screen.findByRole("dialog");
  await waitFor(() => expect(heading()).toHaveTextContent("오늘부터 다시 이어가요"));
  expect(screen.getAllByRole("listitem")[0]).toHaveAttribute("data-state", "today");
});
it("after the claim the next cell is marked and tomorrow's catalog amount is shown, bonus included", async () => {
  h.today = today({ attendedToday: false, streak: 5, nextBonusIn: 2 });
  h.post.mockResolvedValue({ points: 2, streak: 6, bonusPoints: 0, stampId: null, attendanceDate: "2026-11-05", replayed: false });
  ui(true);
  fireEvent.click(await screen.findByRole("button", { name: /2/ }));
  await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
  const days = screen.getAllByRole("listitem");
  expect(days[6]).toHaveAttribute("data-state", "tomorrow");
  expect(document.querySelector("[data-attendance-tomorrow='7']")).toHaveTextContent("+12");
  // 내일 줄이 보너스 금액을 말하므로 표의 보너스 줄은 겹쳐 쓰지 않는다.
  expect(screen.queryByText("7일째 보너스")).toBeNull();
  expect(screen.getByText("매일 출석").parentElement).toHaveTextContent("+2");
});
it("on an ordinary tomorrow the daily row gives way to the tomorrow row and the bonus row stays", async () => {
  h.today = today({ attendedToday: true, streak: 1, nextBonusIn: 6 });
  ui(true);
  await screen.findByRole("status");
  // 공통 진행 막대는 --mission-fill(0~1)로 채운다. width 만 주면 채움이 0으로 남는다.
  expect((screen.getByRole("progressbar").firstElementChild as HTMLElement).style.getPropertyValue("--mission-fill")).toBe(String(1 / 7));
  expect(document.querySelector("[data-attendance-tomorrow='2']")).toHaveTextContent("+2");
  expect(screen.queryByText("매일 출석")).toBeNull();
  expect(screen.getByText("7일째 보너스").parentElement).toHaveTextContent("+12");
});
it("remembers the attendance on this device once the server says it is done", async () => {
  h.today = today({ attendedToday: true, streak: 3, nextBonusIn: 4 });
  ui(true);
  await screen.findByRole("status");
  expect(window.localStorage.getItem("kyaa:attendance-seen:u:aespa")).toBe("2026-11-05");
});
