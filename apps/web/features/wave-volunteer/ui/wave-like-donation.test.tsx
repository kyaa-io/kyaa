import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { volunteerCopy } from "../copy";
import { WaveLikeDonation } from "./wave-like-donation";

const state = vi.hoisted(() => ({ authenticated: true, status: "ready", participation: { reaction: null as "like" | "dislike" | null, likeCount: 12, dislikeCount: null, commentCount: 0 }, retry: vi.fn() }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: state.authenticated, user: state.authenticated ? { id: "fixture-a" } : null, getAccessToken: async () => "fixture" }), useByUsAuthStatus: () => ({ ready: true }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, ownerId: "fixture-a", generation: 1 }) }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: () => ({ state: state.status === "ready" ? { status: "ready", data: state.participation } : { status: state.status, code: "UNAVAILABLE" }, retry: state.retry }) }));
const props = { slug: "kyaa-wave-volunteer-2", returnPath: "/kyaa-wave-fanpage?round=2" };
beforeEach(() => { state.authenticated = true; state.status = "ready"; state.participation = { reaction: null, likeCount: 12, dislikeCount: null, commentCount: 0 }; state.retry.mockClear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each(["ko", "en"] as const)("shows a guest the like count and the donation line in %s; the button signs in and comes back", locale => {
  state.authenticated = false;
  const t = volunteerCopy[locale];
  render(<WaveLikeDonation {...props} locale={locale} />);
  expect(screen.getByText(t.likeCount.replace("{0}", "12"))).toBeInTheDocument();
  expect(screen.getByText(t.donation)).toBeInTheDocument();
  const like = screen.getByRole("link", { name: t.like });
  expect(new URL(like.getAttribute("href")!, "https://kyaa.test").searchParams.get("returnTo")).toBe(`/kyaa-wave-fanpage?round=2&locale=${locale}`);
});

it("likes and cancels with the server count, sending like then none", async () => {
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const choice = JSON.parse(String(init.body)).reaction;
    return Response.json({ reaction: choice === "none" ? null : choice, likeCount: choice === "like" ? 13 : 12, dislikeCount: null, commentCount: 0 });
  });
  vi.stubGlobal("fetch", fetch);
  render(<WaveLikeDonation {...props} locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "좋아요" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "좋아요" })).toHaveAttribute("aria-pressed", "true"));
  expect(screen.getByText("좋아요 13개")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "좋아요" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "좋아요" })).toHaveAttribute("aria-pressed", "false"));
  expect(screen.getByText("좋아요 12개")).toBeInTheDocument();
  expect(fetch.mock.calls.map(([url, init]) => [url, JSON.parse(String(init.body)).reaction])).toEqual([["/api/notices/kyaa-wave-volunteer-2/reaction", "like"], ["/api/notices/kyaa-wave-volunteer-2/reaction", "none"]]);
});

it("rolls back a failed like", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "FAN_WEB_UNAVAILABLE" } }, { status: 503 })));
  render(<WaveLikeDonation {...props} locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "좋아요" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "좋아요" })).toHaveAttribute("aria-pressed", "false"));
  expect(screen.getByText("좋아요 12개")).toBeInTheDocument();
});

it("offers a retry when the count cannot be read", () => {
  state.status = "error";
  render(<WaveLikeDonation {...props} locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(state.retry).toHaveBeenCalled();
});
