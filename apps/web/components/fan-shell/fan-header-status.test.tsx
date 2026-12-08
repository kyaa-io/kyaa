import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SelectedBias, SelectedBiasOption } from "@/features/selected-bias/ui/use-selected-bias";
import { APP_LOCALES } from "@/i18n/locales";
import { headerStatusCopy } from "./fan-header-status-copy";

const state = vi.hoisted(() => ({
  pathname: "/benefits",
  auth: { authenticated: true, ownerKey: "member:0", ready: true },
  bias: {} as SelectedBias,
  wallet: { data: { points: 1260 } as { points: number } | undefined, error: false, failure: undefined as { status: number } | undefined, retry: vi.fn() },
}));
vi.mock("@/features/groups/ui/use-group-resource", () => ({ useGroupRequest: () => state.auth, useGroupResource: () => state.wallet, GROUP_WALLET_CHANGED_EVENT: "wallet-changed" }));
vi.mock("@/features/selected-bias/ui/use-selected-bias", () => ({ useSelectedBias: () => state.bias }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname, useSearchParams: () => new URLSearchParams("locale=ko") }));
import { FanHeaderStatus } from "./fan-header-status";

const selected = { slug: "favorite-a", name: "Current favorite", tier: "Bronze", hearts: 0, image: "", passportId: "passport-a", stage: null } satisfies SelectedBiasOption;
const chip = () => document.querySelector<HTMLElement>("[data-header-status]")!;
const gradeLink = () => screen.getByRole("link", { name: /내 팬 활동/ });
const milesLink = () => document.querySelector<HTMLAnchorElement>("a[data-header-miles]")!;

beforeEach(() => {
  state.pathname = "/benefits";
  state.auth = { authenticated: true, ownerKey: "member:0", ready: true };
  state.bias = { status: "ready", selected, unverified: null, options: [selected], select: vi.fn(), retry: vi.fn() };
  state.wallet = { data: { points: 1260 }, error: false, failure: undefined, retry: vi.fn() };
});

describe("header capsule", () => {
  // 제보 196514: 골드 → MY(지금처럼), 마일리지 → 굿즈(/benefits).
  it("links the grade to MY and the mileage to 굿즈, and opens no panel", () => {
    render(<FanHeaderStatus locale="ko" />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(gradeLink()).toHaveAttribute("href", "/my?locale=ko&passport=favorite-a#my-passport");
    expect(gradeLink()).toHaveAccessibleName("내 팬 활동 · 브론즈");
    expect(gradeLink()).not.toHaveTextContent("1,260");
    const miles = screen.getByRole("link", { name: "1,260 마일리지" });
    expect(miles).toHaveAttribute("href", "/benefits?locale=ko");
    expect(miles).toHaveTextContent("1,260");
    expect(miles.querySelector('img[src="/images/economy/mileage-coin.webp"]')).not.toBeNull();
    expect(chip().querySelector('img[src="/images/dukjil-duo/glyph-heart-160.webp"]')).toBeNull();
    fireEvent.click(miles);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(miles).not.toHaveAttribute("aria-expanded");
  });

  it.each(["/", "/pages/groups", "/chemi", "/my", "/knowingstudy"])("shows one tier badge and points on %s", pathname => {
    state.pathname = pathname;
    state.bias.selected = { ...selected, tier: "Gold", hearts: 17 };
    state.wallet.data = { points: 987654321 };
    render(<FanHeaderStatus locale="ko" />);
    const link = chip();
    expect(gradeLink()).toHaveAccessibleName(/골드/);
    expect(milesLink()).toHaveAccessibleName("987,654,321 마일리지");
    expect(gradeLink()).not.toHaveAccessibleName(/하트/);
    // 사용자 11/26 193853: the tier is named in words (골드), never with a stage numeral.
    expect(link.querySelector("[data-header-tier]")).toHaveTextContent(/^골드$/);
    expect(link.querySelectorAll("img")).toHaveLength(2);
    expect(link.querySelector('img[src*="/tiers/emblem-v2/badge/gold.webp"]')).not.toBeNull();
    expect(link.querySelector('img[src*="tier-numerals"]')).toBeNull();
  });

  it("shows the named favorite grade before points even with a higher passport", () => {
    state.bias.options = [{ ...selected, slug: "other", tier: "Gold" }, selected];
    render(<FanHeaderStatus locale="ko" />);
    const label = chip().querySelector("[data-header-tier]")!;
    expect(gradeLink().nextElementSibling).toBe(milesLink());
    expect(milesLink()).toHaveTextContent("1,260");
    expect(label.querySelector("img")?.getAttribute("src")).toContain("/images/passport/tiers/emblem-v2/badge/bronze.webp");
    expect(gradeLink()).toHaveAccessibleName(/브론즈/);
  });

  it("shows the highest passport grade when no favorite is named", () => {
    const gold = { ...selected, slug: "other", tier: "Gold", stage: { key: "gold-2", tier: "Gold", subdivision: 2 } } satisfies SelectedBiasOption;
    state.bias.selected = null;
    state.bias.options = [selected, gold];
    render(<FanHeaderStatus locale="ko" />);
    expect(gradeLink()).toHaveAttribute("href", "/my?locale=ko&passport=other#my-passport");
    expect(chip().querySelector("[data-header-tier]")).toHaveAttribute("title", "골드 Ⅱ");
    expect(chip().querySelector("[data-header-tier]")).toHaveTextContent(/^골드 Ⅱ$/);
    expect(chip().querySelector('img[src*="/tiers/emblem-v2/badge/gold-2.webp"]')).not.toBeNull();
  });

  it("omits the grade without any passport", () => {
    state.bias = { ...state.bias, status: "empty", selected: null, options: [] };
    render(<FanHeaderStatus locale="ko" />);
    expect(screen.getAllByRole("link")).toEqual([milesLink()]);
    expect(milesLink()).toHaveAttribute("href", "/benefits?locale=ko");
    expect(chip().querySelector("[data-header-tier]")).toBeNull();
  });

  it("re-reads the wallet and the hearts when the wallet changes", () => {
    render(<FanHeaderStatus locale="ko" />);
    window.dispatchEvent(new Event("wallet-changed"));
    expect(state.wallet.retry).toHaveBeenCalledOnce();
    expect(state.bias.retry).toHaveBeenCalledOnce();
  });

  it("signed out shows only the small login link — no join chip, no retained member data", () => {
    const view = render(<FanHeaderStatus locale="ko" />);
    state.auth = { ...state.auth, authenticated: false, ownerKey: "guest:1" };
    view.rerender(<FanHeaderStatus locale="ko" />);
    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute("href", expect.stringContaining("/login"));
    expect(screen.queryByText("모임에 가입해보세요")).not.toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.queryByText(/1,260|Current favorite/)).not.toBeInTheDocument();
  });

  it("logged in without a favorite keeps the compact capsule with points only — no illustration, no join prompt", () => {
    state.bias = { status: "empty", selected: null, unverified: null, options: [], select: vi.fn(), retry: vi.fn() };
    render(<FanHeaderStatus locale="ko" />);
    expect(milesLink()).toHaveAttribute("href", "/benefits?locale=ko");
    expect(chip()).toHaveTextContent("1,260");
    expect(screen.queryByText("모임에 가입해보세요")).not.toBeInTheDocument();
    expect(chip().querySelector('img[src*="join-community"]')).toBeNull();
    expect(document.querySelector("[data-header-tier]")).toBeNull();
  });

  it.each([401, 403])("hides retained member data after a %i wallet response", status => {
    state.wallet.failure = { status };
    render(<FanHeaderStatus locale="ko" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", expect.stringContaining("/login"));
    expect(screen.queryByText(/1,260/)).not.toBeInTheDocument();
  });

  it("omits unknown hearts and leaves unknown points blank", () => {
    state.bias = { ...state.bias, selected: { ...selected, hearts: undefined }, status: "error" };
    state.wallet = { ...state.wallet, data: undefined, error: true };
    render(<FanHeaderStatus locale="ko" />);
    expect(chip()).toHaveTextContent(/^$/);
    expect(chip().querySelector('img[src="/images/dukjil-duo/glyph-heart-160.webp"]')).toBeNull();
    expect(milesLink()).toHaveAccessibleName("마일리지");
    expect(screen.queryByRole("link", { name: /내 팬 활동/ })).toBeNull();
  });

  it("compacts large visible values but keeps the full counts accessible", () => {
    state.wallet.data = { points: 1234567 };
    state.bias.selected = { ...selected, hearts: 1234567 };
    render(<FanHeaderStatus locale="ko" />);
    expect(chip()).not.toHaveTextContent("1,234,567");
    expect(gradeLink()).not.toHaveAccessibleName(/하트 1,234,567/);
    expect(milesLink()).toHaveAccessibleName("1,234,567 마일리지");
  });

  it.each([["ko", "브론즈"], ["en", "Bronze"], ["ja", "ブロンズ"]] as const)("displays the grade name in %s", (locale, grade) => {
    render(<FanHeaderStatus locale={locale} />);
    expect(screen.getAllByRole("link")[0]).toHaveAccessibleName(new RegExp(grade));
  });

  it.each(APP_LOCALES)("provides translated labels in %s", locale => {
    render(<FanHeaderStatus locale={locale} />);
    const c = headerStatusCopy(locale);
    const [grade, miles] = screen.getAllByRole("link");
    expect(grade).toHaveAttribute("href", `/my?locale=${locale}&passport=favorite-a#my-passport`);
    expect(miles).toHaveAttribute("href", `/benefits?locale=${locale}`);
    expect(grade.getAttribute("aria-label")).not.toBe(miles.getAttribute("aria-label"));
    expect(Object.values(c).every(value => value.length > 0)).toBe(true);
  });
});

// 제보 196514: 등급과 마일리지는 링크 안 간격(4)보다 한 단계 넓은 8로 떨어진다. 링크 테두리가 남으면 보이는 거리가 10이 된다.
describe("header capsule spacing", () => {
  const css = readFileSync(join(__dirname, "fan-header-status.module.css"), "utf8");
  it("separates the grade and mileage links by --space-2 with no border inside the pair", () => {
    expect(css).toMatch(/\.status\s*\{[^}]*gap:\s*var\(--space-2\)/);
    expect(css).toMatch(/\.status > \.trigger\s*\{[^}]*border-width:\s*0/);
    expect(css).toMatch(/\.value\s*\{[^}]*gap:\s*var\(--space-1\)/);
  });
});
