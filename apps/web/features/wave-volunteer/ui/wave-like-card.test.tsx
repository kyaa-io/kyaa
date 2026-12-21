import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { meetingCopy } from "../meeting-copy";

const state = vi.hoisted(() => ({ status: "ready" as "ready" | "loading" | "error", participation: { reaction: null as "like" | null, likeCount: 3, dislikeCount: null, commentCount: 0 }, request: vi.fn(), authenticated: true }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: state.authenticated, user: { id: "u1" } }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ownerId: "u1", generation: 0 }) }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: () => ({ state: state.status === "ready" ? { status: "ready", data: state.participation } : { status: state.status }, retry: vi.fn() }) }));
vi.mock("@/features/content-safety/ui/use-content-mutation", () => ({ useContentMutation: () => ({ busy: false, error: "", request: state.request }) }));
vi.mock("./wave-meeting-parts", () => ({ useWaveStanding: () => "participant" }));
import { WaveLikeCard } from "./wave-like-card";

const ko = meetingCopy.ko;
beforeEach(() => { state.status = "ready"; state.participation = { reaction: null, likeCount: 3, dislikeCount: null, commentCount: 0 }; state.authenticated = true; state.request.mockReset(); });
afterEach(cleanup);

describe("round 2 like card", () => {
  it("fills the side-laid thermometer one degree per like and stops at the 100 degree goal", () => {
    const { container, rerender } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    const thermometer = () => container.querySelector<HTMLElement>("[data-wave-thermometer]");
    expect(thermometer()?.style.getPropertyValue("--wave-temperature")).toBe("0.03");
    state.participation = { ...state.participation, likeCount: 250 };
    rerender(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2&r" />);
    expect(thermometer()?.style.getPropertyValue("--wave-temperature")).toBe("1");
    expect(screen.getByText(ko.goal)).toBeTruthy();
  });
  it("keeps the meter's place while the count loads and when it fails, so the card does not change height", () => {
    state.status = "loading";
    const { container, unmount } = render(<WaveLikeCard round={2} locale="ko" returnPath="/kyaa-wave-fanpage?round=2" />);
    expect(container.querySelector("[data-wave-like-count]")?.getAttribute("data-wave-like-count")).toBe("loading");
    expect(container.querySelector("[data-placeholder]")).toBeTruthy();
    expect(container.querySelector("[data-wave-thermometer]")).toBeTruthy();
    expect(screen.getByText(ko.goal)).toBeTruthy();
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
