import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const daily = (points: number) => ({ points, dailyLimit: 3 });
const rules = { checkin: { points: 2 }, post: daily(20), comment: daily(3), reaction: daily(1), share: daily(10), invite: { points: 200, dailyLimit: null }, proof: { points: 100, dailyLimit: null } };
const h = vi.hoisted(() => ({ auth: true, catalog: undefined as unknown, remaining: 3 }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({
  GroupRequestError: class extends Error {},
  useGroupRequest: () => ({ request: () => Promise.resolve(h.catalog), authenticated: h.auth, ready: true, ownerKey: "u" }),
  useGroupResource: (url: string | null) => {
    const action = { count: 3 - h.remaining, points: 0, remaining: h.remaining, stamped: false };
    if (url?.startsWith("/api/groups?mine=joined")) return { data: { items: [] }, failure: undefined, loading: false, retry: vi.fn() };
    return { data: url?.startsWith("/api/me/dukjil/today") ? { kstDate: "2027-01-02", policyActive: true, totalPoints: 0, hasPassport: true, attendance: { attendedToday: h.remaining === 0, streak: 1, nextBonusIn: 6 },
      actions: { post: action, comment: action, reaction: action, share: action, invite: { count: 0, points: 0, remaining: null, stamped: false }, proof: { count: 0, points: 0, remaining: null, stamped: false } } } : undefined, failure: undefined, loading: false, retry: vi.fn() };
  },
}));
import { ChemiReleaseProvider } from "@/features/chemi/ui/chemi-release";
import { DukjilProvider, resetDukjilCatalogCache } from "./dukjil-provider";
import { FanMissions, type GroupMissionLinks } from "./fan-missions";

type Options = { slug?: string; enabled?: boolean; all?: boolean; group?: GroupMissionLinks; locale?: "ko" | "mn"; preview?: number };
const tree = ({ slug = "changha", enabled = true, all, group, locale = "ko", preview }: Options = {}) => <ChemiReleaseProvider enabled={enabled}>
  <DukjilProvider slug={slug} locale={locale}><FanMissions all={all} group={group} preview={preview} locale={locale} slug={slug} title="팬 활동" passportHref="/passports" proofHref="/proof" onAttendance={() => {}} /></DukjilProvider>
</ChemiReleaseProvider>;
const keys = () => [...document.querySelectorAll("li[data-mission]")].map(row => row.getAttribute("data-mission"));
const chemi = () => document.querySelector<HTMLElement>('li[data-mission="chemi"]');

beforeEach(() => { window.sessionStorage.clear(); resetDukjilCatalogCache(); h.auth = true; h.remaining = 3; h.catalog = { version: 1, rules, missionBook: {} }; vi.stubGlobal("fetch", vi.fn(async () => Response.json({}, { status: 404 }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each(["changha", "elina", "yuna"])("puts 케미 between 공유 and 친구 추천 on %s's page, with +3 and the 케미 tab's address", async slug => {
  render(tree({ slug }));
  await waitFor(() => expect(chemi()).toHaveTextContent("+3"));
  expect(keys()).toEqual(["checkin", "post", "comment", "reaction", "share", "chemi", "invite", "proof"]);
  expect(chemi()!.querySelector("[data-mission-title]")).toHaveTextContent(/^케미$/);
  expect(chemi()!.querySelector("a")).toHaveAttribute("href", "/chemi?locale=ko");
  expect(chemi()!.querySelector("[data-mission-art] img")).toHaveAttribute("src", "/chemi/thumb-overview-128-v2.webp");
});
it("keeps the same place among today's rows on MY, ahead of the missions with no daily limit", async () => {
  render(tree({ all: true }));
  await waitFor(() => expect(chemi()).toHaveTextContent("+3"));
  expect(keys().slice(0, 7)).toEqual(["checkin", "post", "comment", "reaction", "share", "chemi", "invite"]);
  expect(chemi()).not.toHaveAttribute("data-mobile-extra");
  expect(document.querySelector('li[data-mission="invite"]')).toHaveAttribute("data-mobile-extra");
});
it("appears and disappears on MY as the chosen favorite changes", async () => {
  const view = render(tree({ all: true, slug: "bias-x" }));
  await screen.findByText("글쓰기");
  expect(chemi()).toBeNull();
  view.rerender(tree({ all: true, slug: "yuna" }));
  await waitFor(() => expect(chemi()).not.toBeNull());
  view.rerender(tree({ all: true, slug: "bias-x" }));
  await waitFor(() => expect(chemi()).toBeNull());
});
it.each<[string, Options]>([
  ["the 케미 switch is off", { enabled: false }],
  ["the creator has no 케미", { slug: "bias-x" }],
  ["the list belongs to a 모임 or brand page", { group: { write: "/w", comment: "/c" } }],
])("has no 케미 row when %s", async (_, options) => {
  render(tree(options));
  await screen.findByText("글쓰기");
  expect(chemi()).toBeNull();
});
it("sends a signed-out press to the login that comes back to 케미", async () => {
  h.auth = false;
  render(tree());
  await waitFor(() => expect(chemi()).toHaveTextContent("+3"));
  const href = new URL(chemi()!.querySelector("a")!.getAttribute("href")!, "https://example.test");
  expect(href.pathname).toBe("/login");
  expect(decodeURIComponent(href.search)).toContain("/chemi?locale=ko");
});
it("shows the row without +3 while the mileage policy is off", async () => {
  h.catalog = { version: null, rules: {}, missionBook: null };
  render(tree());
  await waitFor(() => expect(keys()).toEqual(["checkin", "post", "comment", "chemi"]));
  expect(chemi()!.textContent).toBe("케미");
});
it.each([3, 0])("claims no count or done stamp for 케미, whatever the other rows say (remaining=%i)", async remaining => {
  h.remaining = remaining;
  render(tree({ all: true }));
  await waitFor(() => expect(document.querySelector('li[data-mission="post"]')).toHaveAttribute("data-done", String(remaining === 0)));
  expect(chemi()).toHaveAttribute("data-done", "false");
  expect(chemi()!.textContent).toMatch(/^케미\+3/);
  expect(chemi()!.querySelector("[role=progressbar], [data-mission-count], [data-mission-stamp]")).toBeNull();
  // The reward pulse asks for the missions the screen can tell are left; 케미 alone never starts it.
  if (remaining === 0) expect(document.querySelector("[data-nudge]")).toBeNull();
  else await waitFor(() => expect(document.querySelector("[data-nudge]")).not.toBeNull());
});
it("keeps the menu's name in every language", async () => {
  render(tree({ locale: "mn" }));
  await waitFor(() => expect(chemi()!.querySelector("[data-mission-title]")).toHaveTextContent(/^케미$/));
  expect(chemi()!.querySelector("a")).toHaveAttribute("href", "/chemi?locale=mn");
});
it("stays behind 전체 보기 where a page shows three rows first", async () => {
  render(tree({ preview: 3 }));
  await screen.findByText("글쓰기");
  expect(chemi()).toBeNull();
  screen.getByRole("button", { name: /전체 보기/ }).click();
  await waitFor(() => expect(chemi()).not.toBeNull());
});
