import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BannerSlotMap, HomeBanner } from "@/features/home/domain/home-banner";
import { AdRewardReleaseProvider } from "@/features/home/ui/ad-reward-release";

const slots = vi.hoisted(() => ({ home: {} as BannerSlotMap, dukjil: {} as BannerSlotMap }));
vi.mock("./banner-slot-source", () => ({ useBannerSlots: (area: "home" | "dukjil") => slots[area] }));
vi.mock("@/features/home/ui/home-thin-banner", () => ({
  ThinBanner: ({ banner, size }: { banner: HomeBanner; size: string }) => <span data-shown={banner.id} data-size={size} />,
}));
import { SponsorFallback } from "./sponsor-fallback";

const art = { id: "22222222-2222-4222-8222-222222222222", url: "/a.webp", width: 716, height: 320, mimeType: "image/webp", revision: 1 };
const ad = (n: number, placement: HomeBanner["placement"]): HomeBanner => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, kind: "announcement", celebrityId: null, title: `광고 ${n}`, description: "", ctaLabel: "쇼핑하기",
  href: `https://shop${n}.example/`, alt: "광고 그림", desktopImage: art, mobileImage: art, category: "ad", placement,
});
const WORDS_IN_ART = ad(4, "home_mid");
const DAY_MS = 86_400_000;

/** The id the slot shows on each of the next `days` days (KST rotation), `null` when the slot draws nothing. */
function shownOverDays(days: number, horizontal: boolean, placement: "home_below_board" | "dukjil_mid" | "board_side" = "home_below_board") {
  const shown: (string | null)[] = [];
  for (let day = 0; day < days; day += 1) {
    vi.setSystemTime(new Date("2026-12-18T00:00:00+09:00").getTime() + day * DAY_MS);
    const { container, unmount } = render(<AdRewardReleaseProvider enabled><SponsorFallback locale="ko" placement={placement} horizontal={horizontal} /></AdRewardReleaseProvider>);
    shown.push(container.querySelector("[data-shown]")?.getAttribute("data-shown") ?? null);
    unmount();
  }
  return shown;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  slots.home = { home_below_board: ad(1, "home_below_board"), home_mid: WORDS_IN_ART };
  slots.dukjil = { dukjil_side: ad(2, "dukjil_side"), dukjil_mid: undefined };
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("SponsorFallback pool", () => {
  it("never lends a picture that already carries its words to the borrowed band, whichever day it is", () => {
    const shown = shownOverDays(6, true);
    expect(shown).not.toContain(WORDS_IN_ART.id);
    expect(new Set(shown)).toEqual(new Set([ad(1, "home_below_board").id, ad(2, "dukjil_side").id]));
  });

  it("keeps a words-in-art banner out of the band from the dukjil middle slot too", () => {
    slots.home = { home_below_board: ad(1, "home_below_board") };
    slots.dukjil = { dukjil_side: ad(2, "dukjil_side"), dukjil_mid: ad(5, "dukjil_mid") };
    expect(shownOverDays(6, true, "dukjil_mid")).not.toContain(ad(5, "dukjil_mid").id);
  });

  it("still lends it to the square sidebar, whose picture has no words, so it keeps rotating there", () => {
    expect(shownOverDays(6, false, "board_side")).toContain(WORDS_IN_ART.id);
  });

  it("keeps the other sponsors' band rotation the same as when no words-in-art banner exists", () => {
    const withIt = shownOverDays(6, true);
    slots.home = { home_below_board: ad(1, "home_below_board") };
    expect(withIt).toEqual(shownOverDays(6, true));
  });

  it("draws nothing in the band when the only ad is a words-in-art one", () => {
    slots.home = { home_mid: WORDS_IN_ART };
    slots.dukjil = {};
    expect(shownOverDays(2, true)).toEqual([null, null]);
  });
});
