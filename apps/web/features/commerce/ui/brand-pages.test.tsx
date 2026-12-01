// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import real from "@/server/commerce/__fixtures__/commerce-real-sql.json";

const state = vi.hoisted(() => ({ data: undefined as unknown, request: vi.fn() }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({
  useGroupRequest: () => ({ request: state.request, authenticated: true, ready: true, ownerKey: "member:0" }),
  useGroupResource: () => ({ data: state.data, error: false, retry: () => undefined }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: () => undefined, prefetch: () => undefined, push: () => undefined }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
import { creatorCommerceSchema } from "../domain/commerce";
import { BrandDetailPage, BrandListPage } from "./brand-pages";

const guest = creatorCommerceSchema.parse(real.guest);
beforeEach(() => { state.data = guest; state.request.mockReset(); });
afterEach(cleanup);

it("lists the published brands with a link to each one", () => {
  render(<BrandListPage slug="leeyoonmi" creatorName="이윤미" locale="ko" />);
  expect(screen.getByRole("link", { name: /바르도/ })).toHaveAttribute("href", "/c/leeyoonmi/brands/bardot?locale=ko");
  expect(screen.getByRole("link", { name: /윤미언니/ })).toHaveAttribute("href", "/c/leeyoonmi/brands/yoonmiunni?locale=ko");
});

it("sends the clicked link's key, keeps the outward address, and shows the reward once it is paid", async () => {
  state.request.mockResolvedValue(real.clickPaid);
  const { container } = render(<BrandDetailPage slug="leeyoonmi" brandSlug="bardot" locale="ko" />);
  const official = screen.getByRole("link", { name: /bardotparis\.com/ });
  expect(official).toHaveAttribute("href", "https://bardotparis.com/");
  expect(official).toHaveAttribute("target", "_blank");
  expect(container.querySelector("[data-earn-badge=corner]")).not.toBeNull();
  official.addEventListener("click", event => event.preventDefault());
  fireEvent.click(official);
  expect(state.request).toHaveBeenCalledWith("/api/celebrities/leeyoonmi/brands/bardot/click", { method: "POST", body: JSON.stringify({ linkKey: "official" }), keepalive: true });
  await waitFor(() => expect(container.querySelector("[data-earn-badge=done]")).not.toBeNull());
  expect(container.querySelector("[data-earn-badge=corner]")).toBeNull();
});

it("shows no reward after the day's five and never blocks the link when the record fails", async () => {
  state.data = { ...guest, reward: { ...guest.reward, remaining: 0 } };
  state.request.mockRejectedValue(new Error("offline"));
  const { container } = render(<BrandDetailPage slug="leeyoonmi" brandSlug="bardot" locale="ko" />);
  expect(container.querySelector("[data-earn-badge=corner]")).toBeNull();
  const official = screen.getByRole("link", { name: /bardotparis\.com/ });
  let blocked = true;
  official.addEventListener("click", event => { blocked = event.defaultPrevented; event.preventDefault(); });
  fireEvent.click(official);
  expect(blocked).toBe(false);
  await waitFor(() => expect(state.request).toHaveBeenCalled());
});

it("says so when the brand is not on this page", () => {
  render(<BrandDetailPage slug="leeyoonmi" brandSlug="ytherapy" locale="ko" />);
  expect(screen.getByText("찾는 브랜드가 없어요")).toBeInTheDocument();
});
