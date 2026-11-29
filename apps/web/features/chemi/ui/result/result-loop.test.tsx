// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ResultLoop } from "./result-loop";
import { SharedCount } from "./shared-count";

const auth = vi.hoisted(() => ({ ready: true, authenticated: true, user: { id: "u" }, getAccessToken: async () => "t" }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth }));
const record = vi.hoisted(() => vi.fn());
vi.mock("@/features/analytics/client/chemi-next-event", () => ({ recordChemiResultNext: record }));

const mine = {
  matchAvailable: true,
  readings: [{ content: "saju", character: "elina", readingId: "r-saju" }],
  seen: [{ content: "fortune", character: "elina" }],
  rewardable: ["elina", "yuna"],
};
let calls: { url: string; init?: RequestInit }[];
let respond: (url: string) => Response;
const assign = vi.fn();

beforeEach(() => {
  calls = [];
  respond = (url) => Response.json(url === "/api/chemi/loop" ? mine : { readingId: "r-new" });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { calls.push({ url, init }); return respond(url); }));
  vi.stubGlobal("location", { ...window.location, assign });
  window.sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); record.mockReset(); assign.mockReset(); auth.authenticated = true; });

const row = (name: string) => document.querySelector(`[data-result-loop-row="${name}"]`)!;
const cells = (name: string) => [...row(name).querySelectorAll("a")];

it("shows seen and 3P marks on other creators and done contents last", async () => {
  render(<ResultLoop locale="ko" content="fortune" character="changha" />);
  await waitFor(() => expect(row("creators")).toBeTruthy());
  const [elina, yuna] = cells("creators");
  expect(elina.textContent).toContain("오늘 봤어요");
  expect(elina.querySelector("[data-earn-badge]")).toBeNull();
  expect(yuna.querySelector("[data-earn-badge]")?.textContent).toContain("+3");
  const contents = cells("contents");
  expect(contents).toHaveLength(5);
  expect(contents.at(-1)!.getAttribute("href")).toBe("/chemi/saju?locale=ko&c=elina&step=result&r=r-saju");
  expect(contents[0].getAttribute("href")).toBe("/chemi/star?locale=ko&c=changha");
  expect(record).toHaveBeenCalledWith({ step: "view", from: "fortune" });
});

it("opens another creator's result with one tap", async () => {
  render(<ResultLoop locale="ko" content="fortune" character="changha" />);
  await waitFor(() => expect(row("creators")).toBeTruthy());
  fireEvent.click(cells("creators")[1]);
  fireEvent.click(cells("creators")[1]);
  await waitFor(() => expect(assign).toHaveBeenCalledWith("/chemi/fortune?locale=ko&c=yuna&step=result&r=r-new"));
  const posts = calls.filter((call) => call.init?.method === "POST");
  expect(posts).toHaveLength(1);
  expect(JSON.parse(String(posts[0].init!.body))).toEqual({ content: "fortune", kind: "daily", character: "yuna" });
  expect(record).toHaveBeenCalledWith({ step: "open", from: "fortune", row: "creator", to: "fortune" });
});

it("falls back to the content's entry screen when the reading cannot be made, with the saju kind", async () => {
  respond = (url) => url === "/api/chemi/loop" ? Response.json(mine) : Response.json({ error: { code: "CHEMI_BIRTH_REQUIRED" } }, { status: 409 });
  render(<ResultLoop locale="en" content="saju" character="changha" />);
  await waitFor(() => expect(row("creators")).toBeTruthy());
  fireEvent.click(cells("creators")[0]);
  await waitFor(() => expect(assign).toHaveBeenCalledWith("/chemi/saju?locale=en&c=elina"));
  expect(JSON.parse(String(calls.at(-1)!.init!.body))).toMatchObject({ kind: "first" });
});

it("counts the arrival once on the tapped content's result", async () => {
  window.sessionStorage.setItem("kyaa.chemi.next", JSON.stringify({ from: "fortune", row: "content", to: "tarot" }));
  const first = render(<ResultLoop locale="ko" content="tarot" character="changha" />);
  expect(record).toHaveBeenCalledWith({ step: "arrive", from: "fortune", row: "content", to: "tarot" });
  first.unmount();
  record.mockReset();
  render(<ResultLoop locale="ko" content="tarot" character="changha" />);
  expect(record.mock.calls.map(([event]) => event.step)).toEqual(["view"]);
});

it("keeps the list without marks when the state cannot be read", async () => {
  respond = () => new Response(null, { status: 503 });
  render(<ResultLoop locale="ko" content="run" character="elina" />);
  await waitFor(() => expect(row("creators")).toBeTruthy());
  expect(cells("creators").map((cell) => cell.getAttribute("href"))).toEqual(["/chemi/games/run?locale=ko&c=changha", "/chemi/games/run?locale=ko&c=yuna"]);
  expect(screen.queryByText("오늘 봤어요")).toBeNull();
});

it("is a single 케미 row with no creator row outside chemi, and asks nothing personal of a guest", async () => {
  auth.authenticated = false;
  render(<ResultLoop locale="ko" content={null} />);
  await waitFor(() => expect(row("contents")).toBeTruthy());
  expect(document.querySelector('[data-result-loop-row="creators"]')).toBeNull();
  expect(screen.getByRole("heading").textContent).toBe("케미");
  expect(calls[0].init?.headers).toEqual({});
});

it("puts the real sharer count under the share button and nothing for zero", async () => {
  respond = () => Response.json({ participation: null, shared: { period: "week", count: 1200 } });
  const view = render(<SharedCount locale="ko" />);
  await waitFor(() => expect(view.container.textContent).toBe("이번 주 1,200명이 케미 결과를 공유했어요"));
  view.unmount();
  respond = () => Response.json({ participation: null, shared: null });
  const empty = render(<SharedCount locale="ko" />);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(empty.container.textContent).toBe("");
});
