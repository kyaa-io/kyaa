import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { meetingCopy } from "../meeting-copy";

const state = vi.hoisted(() => ({ status: "ready" as "ready" | "loading" | "error", participation: { reaction: null as "like" | null, likeCount: 3, dislikeCount: null, commentCount: 0 }, request: vi.fn(), authenticated: true }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: state.authenticated, user: { id: "u1" } }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ownerId: "u1", generation: 0 }) }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: () => ({ state: state.status === "ready" ? { status: "ready", data: state.participation } : { status: state.status }, retry: vi.fn() }) }));
vi.mock("@/features/content-safety/ui/use-content-mutation", () => ({ useContentMutation: () => ({ busy: false, error: "", request: state.request }) }));
vi.mock("./wave-meeting-parts", () => ({ useWaveStanding: () => "participant" }));
import { WaveLikeCard, heatTier, mercuryRatio } from "./wave-like-card";

const ko = meetingCopy.ko;
beforeEach(() => { state.status = "ready"; state.participation = { reaction: null, likeCount: 3, dislikeCount: null, commentCount: 0 }; state.authenticated = true; state.request.mockReset(); });
afterEach(cleanup);

describe("round 2 like card", () => {
  it("has no goal: the mercury only approaches the edge and no 100 degree target is drawn", () => {
    const { container, rerender } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    const thermometer = () => container.querySelector<HTMLElement>("[data-wave-thermometer]");
    const ratio = () => Number(thermometer()?.style.getPropertyValue("--wave-temperature"));
    expect(ratio()).toBeCloseTo((0.92 * 3) / 303, 4);
    for (const likeCount of [82, 100, 350, 1000, 12345]) {
      state.participation = { ...state.participation, likeCount };
      rerender(<WaveLikeCard round={2} locale="ko" returnPath={`/kyaa-wave-fanpage?round=2&r=${likeCount}`} />);
      expect(ratio()).toBeGreaterThan(0);
      expect(ratio()).toBeLessThan(0.92);
    }
    expect(Object.keys(meetingCopy.ko)).not.toContain("goal");
    expect(Object.keys(meetingCopy.en)).not.toContain("goal");
    expect(container.textContent).not.toMatch(/100\s*(도|°)|목표|Goal/);
  });
  it("keeps getting hotter past 100 degrees: steam from 100 and a darker, steamier heart from 1,000", () => {
    expect(mercuryRatio(0)).toBe(0);
    expect(mercuryRatio(1000)).toBeGreaterThan(mercuryRatio(350));
    expect(mercuryRatio(12345)).toBeGreaterThan(mercuryRatio(1000));
    expect(mercuryRatio(12345)).toBeLessThan(0.92);
    expect(mercuryRatio(1_000_000_000)).toBeLessThan(0.92 + 1e-6);
    expect([0, 82, 99].map(heatTier)).toEqual(["warm", "warm", "warm"]);
    expect([100, 350, 999].map(heatTier)).toEqual(["hot", "hot", "hot"]);
    expect([1000, 12345, 1_000_000].map(heatTier)).toEqual(["boil", "boil", "boil"]);
    const { container, rerender } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    const tier = () => container.querySelector("[data-wave-thermometer]")?.getAttribute("data-heat");
    expect(tier()).toBe("warm");
    state.participation = { ...state.participation, likeCount: 12345 };
    rerender(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2&r" />);
    expect(tier()).toBe("boil");
  });
  it("keeps the meter's place while the count loads and when it fails, so the card does not change height", () => {
    state.status = "loading";
    const { container, unmount } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    expect(container.querySelector("[data-wave-like-count]")?.getAttribute("data-wave-like-count")).toBe("loading");
    expect(container.querySelector("[data-placeholder]")).toBeTruthy();
    expect(container.querySelector("[data-wave-thermometer]")).toBeTruthy();
    unmount();
    state.status = "error";
    const failed = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />).container;
    expect(screen.getByRole("alert").textContent).toContain(ko.likeFailed);
    expect(screen.getByRole("button", { name: ko.retry })).toBeTruthy();
    expect(failed.querySelector("[data-wave-thermometer]")?.closest("[data-hidden]")).toBeTruthy();
  });
  it("likes once and then shows the done mark, which cannot be pressed again", async () => {
    state.request.mockResolvedValue({ reaction: "like", likeCount: 4, dislikeCount: null, commentCount: 0 });
    render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    fireEvent.click(screen.getAllByRole("button", { name: ko.like })[0]);
    await waitFor(() => expect(screen.getAllByText(ko.liked).length).toBeGreaterThan(0));
    expect(state.request).toHaveBeenCalledTimes(1);
    expect(state.request).toHaveBeenCalledWith("/api/notices/kyaa-wave-volunteer-2/reaction", "PUT", { reaction: "like" });
    expect(screen.queryByRole("button", { name: ko.like })).toBeNull();
    fireEvent.click(screen.getAllByText(ko.liked)[0]);
    expect(state.request).toHaveBeenCalledTimes(1);
  });
  it("shows the done mark in the card and the bottom bar for someone who already liked", () => {
    state.participation.reaction = "like";
    const { container } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    expect(container.querySelectorAll("[data-fan-action-status]")).toHaveLength(2);
    expect(screen.getByText(ko.liked)).toBeTruthy();
    expect(screen.getByText(ko.likesDone.replace("{0}", "3"))).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("tells the shell how tall the bottom bar is, so the footer keeps room behind it, and takes it back when the card goes away", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = this.hasAttribute("data-wave-like-bar") ? 72.2 : 0;
      return { height, width: 390, top: 0, left: 0, right: 390, bottom: height, x: 0, y: 0, toJSON() {} } as DOMRect;
    });
    const root = document.documentElement;
    const { unmount } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    expect(root.style.getPropertyValue("--fan-sticky-bar-clearance")).toBe("73px");
    expect(root.hasAttribute("data-fan-sticky-bar")).toBe(true);
    unmount();
    expect(root.style.getPropertyValue("--fan-sticky-bar-clearance")).toBe("");
    expect(root.hasAttribute("data-fan-sticky-bar")).toBe(false);
    vi.restoreAllMocks();
  });
  it("shows the closed mark instead of the button once the like event is over, and keeps the done mark for someone who liked", () => {
    const { container, rerender } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" likeOpen={false} />);
    expect(screen.getAllByText(ko.likeClosed)).toHaveLength(2);
    expect(container.querySelectorAll("[data-fan-action-status]")).toHaveLength(2);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("3")).toBeTruthy();
    state.participation = { ...state.participation, reaction: "like" };
    rerender(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" likeOpen={false} />);
    expect(screen.getByText(ko.liked)).toBeTruthy();
  });
});
