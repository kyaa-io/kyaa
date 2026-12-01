import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HOME_RANKING_WAIT_MS, markHomeRankingArrived, resetHomeRankingArrivalForTest, useHomeRankingArrived } from "@/features/rankings/ui/home-ranking-arrival";
import type { HomeGalleryPhoto } from "../domain/home-gallery";
import { HomeGallery } from "./home-placeholder-blocks";

afterEach(() => { cleanup(); resetHomeRankingArrivalForTest(); vi.useRealTimers(); });

const photo: HomeGalleryPhoto = { id: "p:0", source: "cms_upload", alt: "사진 설명", sourceHref: "/live/a",
  image: { url: "/api/content-assets/11111111-1111-4111-8111-111111111111", width: 900, height: 1200 } };

it("keeps each tile's place without asking for the picture while held, then asks for the preview size", () => {
  const view = render(<HomeGallery locale="ko" photos={[photo]} hasMore={false} shorts={[]} holdPhotos />);
  expect(view.container.querySelectorAll("img")).toHaveLength(0);
  const frames = view.container.querySelectorAll("[data-photo-held]");
  expect(frames).toHaveLength(2); // one per layout
  expect(frames[0]).toHaveAttribute("aria-label", "사진 설명");
  expect((frames[0] as HTMLElement).style.getPropertyValue("--gallery-photo-ratio")).not.toBe("");
  view.rerender(<HomeGallery locale="ko" photos={[photo]} hasMore={false} shorts={[]} />);
  expect(view.container.querySelector("[data-photo-held]")).toBeNull();
  expect(view.container.querySelector("img")).toHaveAttribute("src", `${photo.image.url}?size=preview`);
});

it("releases the pictures when the fan list arrives, or after the wait if it never does", () => {
  const first = renderHook(() => useHomeRankingArrived());
  expect(first.result.current).toBe(false);
  act(() => markHomeRankingArrived());
  expect(first.result.current).toBe(true);
  first.unmount();
  resetHomeRankingArrivalForTest();
  vi.useFakeTimers();
  const second = renderHook(() => useHomeRankingArrived());
  act(() => { vi.advanceTimersByTime(HOME_RANKING_WAIT_MS); });
  expect(second.result.current).toBe(true);
});
