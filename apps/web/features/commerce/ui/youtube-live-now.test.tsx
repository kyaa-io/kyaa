// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { YouTubeLiveNow } from "./youtube-live-now";

const lives = [{ videoId: "5UmkCFkSUpI", title: "첫째 방송", startedAt: "2026-12-01T10:01:28+00:00" }, { videoId: "9E_zVM_xDWA", title: "둘째 방송", startedAt: "2026-12-01T10:00:21+00:00" }];
const answer = (value: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ lives: value }))));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("plays the latest start first and lets the viewer pick the other broadcast", async () => {
  answer(lives);
  const { container } = render(<YouTubeLiveNow slug="leeyoonmi" locale="ko" />);
  await waitFor(() => expect(container.querySelector("iframe")?.src).toContain("/embed/5UmkCFkSUpI?"));
  fireEvent.click(screen.getByText("방송 2"));
  expect(container.querySelector("iframe")?.src).toContain("/embed/9E_zVM_xDWA?");
});

it("shows no picker for one broadcast and nothing for none", async () => {
  answer([lives[0]]);
  const one = render(<YouTubeLiveNow slug="leeyoonmi" locale="ko" />);
  await waitFor(() => expect(one.container.querySelector("iframe")).not.toBeNull());
  expect(screen.queryByText("방송 1")).toBeNull();
  cleanup();
  answer([]);
  const none = render(<YouTubeLiveNow slug="leeyoonmi" locale="ko" />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(none.container).toBeEmptyDOMElement();
});
