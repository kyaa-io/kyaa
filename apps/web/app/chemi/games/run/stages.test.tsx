import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { getRunCopy } from "./copy";
import { ResultStage } from "./result";
import { SelectStage } from "./select";
import { Track } from "./track";

vi.mock("./render", async (load) => ({ ...await load<typeof import("./render")>(), loadArt: () => new Promise(() => {}) }));

const copy = getRunCopy("ko");
const names = { changha: copy.changha, elina: copy.elina, yuna: copy.yuna };
const select = (props: { waiting: boolean; loading: boolean; errorLine: React.ReactNode; limitPending?: boolean; freeLimit?: number }) => <SelectStage character="changha" pickDisabled={false} onPick={() => {}}
  copy={copy} locale="ko" names={names} rows={[]} loaded={false} footer="" spent={false} startLabel="—P로 1판 더 · 오늘 0번 남음" startDisabled
  onStart={() => {}} onAllRanks={() => {}} reminder={null} {...props} />;

it("holds the start button's place without a count while the lobby is loading", () => {
  const { container } = render(select({ waiting: true, loading: true, errorLine: false }));
  expect(screen.queryByText(/0번 남음/)).toBeNull();
  expect(screen.queryByRole("button", { name: /1판 더|시작/ })).toBeNull();
  expect(container.querySelectorAll("[aria-hidden='true'][class*='bar']").length).toBeGreaterThanOrEqual(4);
});

it("keeps a blank meta line above the waiting button so the button does not move when the lobby answers", () => {
  const { container } = render(select({ waiting: true, loading: true, errorLine: false, limitPending: true }));
  const cta = container.querySelector("[class*='cta']")!;
  expect([...cta.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["\u00a0", "\u00a0"]);
});

it("keeps the ranking card inside one fixed lobby slot whether the ranking is loading, empty or full (CHEMI-DOGFOOD-FIX-R3-1213)", () => {
  const { container, rerender } = render(select({ waiting: true, loading: true, errorLine: false, limitPending: true }));
  const slot = container.querySelector("[class*='rankSlot']")!;
  expect(slot.querySelector("section")).not.toBeNull();
  rerender(select({ waiting: false, loading: false, errorLine: false, limitPending: false, freeLimit: 4 }));
  expect(container.querySelector("[class*='rankSlot']")).toBe(slot);
  expect(slot.nextElementSibling?.className).toMatch(/sideLegend/);
});

it("keeps the remaining-runs line's place in every state and language, including ja whose label joins the count with '・' (CHEMI-DOGFOOD-FIX-R4-1213)", () => {
  const lines = (c: Element) => [...c.querySelector("[class*='cta']")!.querySelectorAll("p")].map((p) => p.textContent);
  const { container, unmount } = render(<SelectStage character="changha" pickDisabled={false} onPick={() => {}} copy={copy} locale="ko" names={names} rows={[]} loaded loading={false} footer="" spent={false}
    startLabel={copy.login} startDisabled={false} onStart={() => {}} onAllRanks={() => {}} reminder={null} waiting={false} errorLine={false} freeLimit={3} />);
  expect(lines(container)).toEqual(["하루 무료 3판", "\u00a0"]);
  unmount();
  const ja = getRunCopy("ja");
  const jaStage = (props: { waiting: boolean; startLabel: string }) => <SelectStage character="changha" pickDisabled={false} onPick={() => {}} copy={ja} locale="ja" names={names} rows={[]} loaded={!props.waiting} footer="" spent={false}
    startDisabled={props.waiting} onStart={() => {}} onAllRanks={() => {}} reminder={null} loading={props.waiting} errorLine={false} limitPending={props.waiting} freeLimit={3} {...props} />;
  const view = render(jaStage({ waiting: true, startLabel: ja.go }));
  expect(lines(view.container)).toEqual(["\u00a0", "\u00a0"]);
  view.rerender(jaStage({ waiting: false, startLabel: ja.start.replace("{name}", "チャンハ").replace("{n}", "3") }));
  expect(lines(view.container)).toEqual(["1日3回無料", "残り3回"]);
  expect(screen.getByRole("button", { name: "チャンハでスタート" })).toBeInTheDocument();
});

it("keeps the same two lines and a button-high place when every game of the day is spent, with or without the reminder button (CHEMI-DOGFOOD-FIX-R4-1213)", () => {
  const spent = (reminder: React.ReactNode) => <SelectStage character="changha" pickDisabled={false} onPick={() => {}} copy={copy} locale="ko" names={names} rows={[]} loaded loading={false} footer="" spent
    startLabel="" startDisabled onStart={() => {}} onAllRanks={() => {}} reminder={reminder} waiting={false} errorLine={false} freeLimit={3} />;
  const { container, rerender } = render(spent(false));
  const cta = container.querySelector("[class*='cta']")!;
  expect([...cta.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["하루 무료 3판", copy.done]);
  expect(cta.querySelector("[class*='ctaHold']")).toBeEmptyDOMElement();
  rerender(spent(<button type="button">{copy.remind}</button>));
  expect(cta.querySelector("[class*='ctaHold']")).toContainElement(screen.getByRole("button", { name: copy.remind }));
});

it("hides the daily free count until the lobby has answered and then shows the lobby's number", () => {
  const { rerender } = render(select({ waiting: true, loading: true, errorLine: false, limitPending: true, freeLimit: undefined }));
  expect(screen.queryByText("하루 무료 3판")).toBeNull();
  rerender(select({ waiting: false, loading: false, errorLine: false, limitPending: false, freeLimit: 4 }));
  expect(screen.getByText("하루 무료 4판")).not.toHaveAttribute("aria-hidden");
});

it("shows only the error line and its retry when the lobby failed", () => {
  render(select({ waiting: true, loading: false, errorLine: <div role="alert">{copy.error}<button type="button">{copy.retry}</button></div> }));
  expect(screen.getByRole("alert")).toHaveTextContent("불러오지 못했어요.");
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  expect(screen.queryByText(/0번 남음/)).toBeNull();
});

it("writes the affinity line as name · 친밀 with the gain on the right, or 오늘 받음 after the first run", () => {
  const props = { character: "changha" as const, copy, locale: "ko", names, rows: [], loaded: true, before: { best: 0 }, saving: false, trial: false, member: true,
    spent: false, free: 1, busy: false, copied: false, onAgain: () => {}, onLogin: () => {}, onShare: () => {}, onAllRanks: () => {}, errorLine: false, reminder: null };
  const { rerender } = render(<ResultStage {...props} result={{ score: 900, exp: 10 }} />);
  expect(screen.getByText("창하 · 친밀")).toBeInTheDocument();
  expect(screen.getByText("+10")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /다시 하기 · 남은 판 1/ })).toBeInTheDocument();
  rerender(<ResultStage {...props} result={{ score: 900, exp: 0 }} />);
  expect(screen.getByText("오늘 받음")).toBeInTheDocument();
});

const sound = { play: () => {}, unlock: () => {}, audible: () => true, watch: () => () => {}, music: () => {}, set: () => {}, close: () => {}, visibility: () => {} } as unknown as import("./sound").RunSound;
const ticket = { playId: "p1", seed: 1 };
const track = (rerun: boolean, pauseRequest: number) => <Track character="changha" ticket={ticket} copy={copy} locale="ko" name={copy.changha}
  sound={sound} soundOn={false} onToggleSound={() => {}} pauseRequest={pauseRequest} onFinish={() => {}} rerun={rerun} />;
const stage = (container: HTMLElement) => container.querySelector("section[data-stage]")!.getAttribute("data-stage");

it("starts a run from the result without the ready veil, and only a new back press pauses it", () => {
  const { container, rerender } = render(track(true, 2));
  expect(stage(container)).toBe("play");
  expect(screen.queryByRole("button", { name: copy.go })).toBeNull();
  rerender(track(true, 3));
  expect(stage(container)).toBe("paused");
});

it("keeps the ready veil on the first run of a visit", () => {
  const { container } = render(track(false, 0));
  expect(stage(container)).toBe("ready");
  expect(screen.getByRole("button", { name: copy.go })).toBeInTheDocument();
});

it("puts the empty-ranking line in the rows' place, not under the participant footer, when no one has played this week", () => {
  const { container } = render(<SelectStage character="changha" pickDisabled={false} onPick={() => {}}
    copy={copy} locale="ko" names={names} rows={[]} loaded loading={false} footer="참여 0명" spent={false} startLabel="시작" startDisabled={false}
    onStart={() => {}} onAllRanks={() => {}} reminder={null} waiting={false} errorLine={false} />);
  const empty = screen.getByText("이번 주 기록이 아직 없어요.");
  expect(empty.parentElement?.tagName).toBe("SECTION");
  expect(container.querySelector("section ol")).toBeNull();
  expect(container.querySelector("section footer")?.textContent).toBe("참여 0명");
});
