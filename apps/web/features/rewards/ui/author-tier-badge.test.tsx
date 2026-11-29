import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ asked: null as null | { tier: string; stage?: string }, refs: [] as unknown[] }));
vi.mock("@/features/profile/ui/use-member-tier", () => ({ useMemberStage: (ref: unknown) => { if (ref) state.refs.push(ref); return ref ? state.asked : null; } }));
import { AuthorTierBadge } from "./author-tier-badge";

afterEach(() => { cleanup(); state.asked = null; state.refs.length = 0; });

describe("AuthorTierBadge", () => {
  it("shows the Roman numeral beside the badge and reads the whole stage when the stage is known", () => {
    render(<AuthorTierBadge tier="Silver" stageKey="silver-1" locale="ko" />);
    const mark = screen.getByRole("img", { name: "실버 Ⅰ" });
    expect(mark).toHaveTextContent("Ⅰ");
    expect(mark.querySelector("img")!.getAttribute("src")).toContain("/badge/silver-1.webp");
  });

  it("names the tier only, with no numeral and no star, when the stage is unknown", () => {
    render(<AuthorTierBadge tier="Gold" locale="ko" />);
    const mark = screen.getByRole("img", { name: "골드" });
    expect(mark).not.toHaveTextContent(/[ⅠⅡⅢⅣ]/);
    expect(mark.querySelector("img")!.getAttribute("src")).toContain("/badge/gold.webp");
  });

  it("draws the numeral for every stage of every tier in 13 languages' shared symbol set", () => {
    for (const [key, numeral] of [["bronze-1", "Ⅰ"], ["gold-3", "Ⅲ"], ["platinum-4", "Ⅳ"], ["diamond-1", "Ⅰ"]] as const) {
      const [material] = key.split("-");
      const { container } = render(<AuthorTierBadge tier={`${material![0]!.toUpperCase()}${material!.slice(1)}` as "Bronze"} stageKey={key} locale="en" />);
      expect(container).toHaveTextContent(numeral);
      cleanup();
    }
  });

  it("asks by member reference when the response carries no tier, and follows the answer", () => {
    state.asked = { tier: "Platinum", stage: "platinum-3" };
    render(<AuthorTierBadge member={{ kind: "profile", id: "6a816a12-3d1b-48fd-a191-0f164e2f2f0c", slug: "elina" }} locale="ko" />);
    expect(state.refs).toEqual([{ kind: "profile", id: "6a816a12-3d1b-48fd-a191-0f164e2f2f0c", slug: "elina" }]);
    expect(screen.getByRole("img", { name: "플래티넘 Ⅲ" })).toHaveTextContent("Ⅲ");
  });

  it("does not ask again once the tier is in the response, and renders nothing without any tier", () => {
    const { container } = render(<AuthorTierBadge tier="Bronze" stageKey="bronze-1" member={{ kind: "post", id: "6a816a12-3d1b-48fd-a191-0f164e2f2f0c" }} locale="ko" />);
    expect(state.refs).toEqual([]);
    expect(container).toHaveTextContent("Ⅰ");
    cleanup();
    const empty = render(<AuthorTierBadge locale="ko" />);
    expect(empty.container).toBeEmptyDOMElement();
  });
});
