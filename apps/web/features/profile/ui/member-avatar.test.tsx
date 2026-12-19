import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ ready: true, authenticated: false, getAccessToken: async () => "member-token" as string | null }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth }));

import { Avatar, MemberAvatar, MemberEmblem } from "./avatar";
import { resetMemberTiersForTest } from "./use-member-tier";

const avatar = { initialCharacterId: "star-cream" as const, characterId: "ghost-lavender" as const, source: "character" as const, hasImage: false, revision: 0 };
const cheer = "11111111-1111-4111-8111-111111111111";
const member = "22222222-2222-4222-8222-222222222222";
const photo = "/images/avatars/star-pink.webp";
const frame = (root: Element) => root.querySelector<HTMLElement>("[data-emblem-frame]");

beforeEach(() => { resetMemberTiersForTest(); auth.authenticated = false; });
afterEach(() => vi.unstubAllGlobals());

describe("profile emblem", () => {
  it("draws the default photo instead of a broken cell when the photo file is missing", () => {
    const { container } = render(<MemberAvatar src="/api/fan-avatars/gone?revision=1" size={32} alt="" />);
    const image = container.querySelector("img")!;
    expect(image.getAttribute("src")).toBe("/api/fan-avatars/gone?revision=1");
    fireEvent.error(image);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("/images/avatars/star-pink.webp");
  });

  it("leaves a photo without a tier as the bare image it was", () => {
    const { container } = render(<MemberAvatar src={photo} size={32} className="parent" alt="팬" />);
    expect(container.firstElementChild?.tagName).toBe("IMG");
    expect(container.firstElementChild).toHaveClass("parent");
    expect(frame(container)).toBeNull();
  });

  it("frames a known tier without stage stars, so a wrong stage is never shown", () => {
    const { container } = render(<MemberAvatar src={photo} size={32} tier="Gold" />);
    expect(container.querySelector("[data-member-avatar]")).toHaveAttribute("data-emblem", "gold");
    expect(frame(container)!.style.getPropertyValue("--emblem-art")).toContain("/images/passport/tiers/emblem-v2/gold.webp");
    expect(container.querySelectorAll("[data-emblem-star]")).toHaveLength(0);
    expect(container.querySelector("img")).toHaveAttribute("src", photo);
  });

  it.each([["bronze-1", 1], ["silver-2", 2], ["gold-3", 3], ["platinum-4", 4], ["diamond-1", 1]] as const)("draws the stage of %s as %i stars of its own tier", (stageKey, count) => {
    const { container } = render(<Avatar avatar={avatar} imageUrl={null} label="" size={24} stageKey={stageKey} />);
    expect(container.querySelector("[data-emblem]")).toHaveAttribute("data-emblem", stageKey.split("-")[0]);
    const stars = [...container.querySelectorAll("[data-emblem-star]")];
    expect(stars).toHaveLength(count);
    for (const star of stars) expect(star).toHaveAttribute("href", `/images/passport/tiers/emblem-v2/star-${stageKey.split("-")[0]}.svg`);
  });

  it("keeps a verified artist's own ring instead of an emblem, for images and wrapped images", () => {
    const { container } = render(<><MemberAvatar src={photo} size={32} tier="Diamond" data-artist-avatar /><MemberEmblem size={40} artist tier="Gold"><img src={photo} alt="" /></MemberEmblem></>);
    expect(container.querySelectorAll("[data-emblem]")).toHaveLength(0);
    expect(container.querySelectorAll("img")).toHaveLength(2);
  });

  it("asks the tiers of every visible avatar in one request and draws the answers", async () => {
    auth.authenticated = true;
    const fetch = vi.fn(async (..._: unknown[]) => Response.json({ tiers: [{ ref: `cheer:${cheer}`, tier: "Silver" }, { ref: `profile:${member}`, tier: "Platinum" }] }));
    vi.stubGlobal("fetch", fetch);
    const { container } = render(<><MemberAvatar src={photo} size={32} member={{ kind: "cheer", id: cheer }} /><MemberAvatar src={photo} size={40} member={{ kind: "profile", id: member }} /></>);
    await waitFor(() => expect(container.querySelectorAll("[data-emblem]")).toHaveLength(2));
    expect([...container.querySelectorAll("[data-emblem]")].map((node) => node.getAttribute("data-emblem"))).toEqual(["silver", "platinum"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(new URL(url, "https://kyaa.test").searchParams.getAll("ref")).toEqual([`cheer:${cheer}`, `profile:${member}`]);
    expect(init.headers).toEqual({ Authorization: "Bearer member-token" });
  });

  it("does not ask about a member without a page when signed out, and keeps the photo if the read fails", async () => {
    const fetch = vi.fn(async (..._: unknown[]) => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    render(<><MemberAvatar src={photo} size={32} alt="guest-view" member={{ kind: "profile", id: member }} /><MemberAvatar src={photo} size={32} alt="public-cheer" member={{ kind: "cheer", id: cheer }} /></>);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(String(fetch.mock.calls[0]![0])).toBe(`/api/member-tiers?ref=${encodeURIComponent(`cheer:${cheer}`)}&stage=1`);
    expect(screen.getByRole("img", { name: "public-cheer" }).parentElement?.hasAttribute("data-member-avatar")).toBe(false);
  });

  it("does not ask when the response already carries the tier", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<MemberAvatar src={photo} size={32} tier="Bronze" member={{ kind: "cheer", id: cheer }} />);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(fetch).not.toHaveBeenCalled();
  });
});
