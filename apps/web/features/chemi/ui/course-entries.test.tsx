import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ value: { authenticated: true, getAccessToken: async () => "t" } }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth.value }));
import { CourseVideoCard } from "./course-video-card";
import { MyCourseStamps } from "./my-course-stamps";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const answer = (ok: boolean, body: unknown = {}) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status: ok ? 200 : 404 })));

it("offers the run under the Andong video only when the 케미 tab answers", async () => {
  answer(true);
  const { rerender } = render(<CourseVideoCard videoId="JHh74aQCwaQ" locale="ko" />);
  const link = await screen.findByRole("link", { name: "이 영상 달리기" });
  expect(link).toHaveAttribute("href", "/chemi/games/run/map/andong?locale=ko");
  expect(screen.getByText("최애 런 · 안동 편")).toBeInTheDocument();
  rerender(<CourseVideoCard videoId="AAAAAAAAAAA" locale="ko" />);
  expect(screen.queryByRole("link", { name: "이 영상 달리기" })).toBeNull();
});

it("draws nothing under the video while the 케미 tab is closed", async () => {
  answer(false);
  render(<CourseVideoCard videoId="JHh74aQCwaQ" locale="en" />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.queryByRole("link")).toBeNull();
});

it("lists an earned map stamp in MY and stays out of the way before the first one", async () => {
  answer(true, { stamps: [{ course: "andong", stars: 3, gold: true, clearedAt: "2026-11-30T01:00:00Z" }] });
  render(<MyCourseStamps locale="ko" />);
  expect(await screen.findByText("콘텐츠 맵 도장")).toBeInTheDocument();
  expect(screen.getByText("안동 편 도장")).toBeInTheDocument();
  expect(screen.getByText("금테 도장")).toBeInTheDocument();
  cleanup();
  answer(true, { stamps: [] });
  const { container } = render(<MyCourseStamps locale="ko" />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
