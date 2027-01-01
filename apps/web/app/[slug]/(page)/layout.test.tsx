import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ detail: null as unknown, roles: [] as string[], cookies: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (name: string) => server.cookies.includes(name) }), headers: async () => new Headers({ host: "kyaa.io" }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/server/groups/public-detail", () => ({ loadPublicGroupDetailBySlug: async () => server.detail, loadPublicGroupPostsEmpty: async () => false, loadPublicGroupHasArtists: async () => false }));
vi.mock("@/server/seo/public-content", () => ({ loadSeoCreator: async () => ({ slug: "elina", roles: server.roles }) }));
vi.mock("@/server/fanpage/public-seeds", () => ({ loadCreatorGallerySeeds: async () => ({}) }));
vi.mock("@/server/commerce/seed", () => ({ readBrandShopSeed: async () => false }));
vi.mock("@/features/commerce/ui/use-brand-shop", () => ({ BrandShopSeed: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/features/groups/ui/group-page-frame", () => ({ CreatorPageFrame: ({ firstLikeSeed }: { firstLikeSeed: string }) => <output>{firstLikeSeed}</output> }));
import CreatorPageLayout from "./layout";

const seed = async () => {
  render(await CreatorPageLayout({ params: Promise.resolve({ slug: "elina" }), children: null }));
  return screen.getByRole("status").textContent;
};
beforeEach(() => { vi.stubEnv("KYAA_GROUPS_ENABLED", "true"); Object.assign(server, { detail: null, roles: ["creator"], cookies: [] }); });

it("holds the large like's place from the creator alone when the page's public detail could not be read", async () => {
  expect(await seed()).toBe("held");
});
it("leaves a brand creator's page unknown while its detail is unread: the browser learns what kind of page it is", async () => {
  server.roles = ["brand"];
  expect(await seed()).toBe("unknown");
});
it("takes a sign-in cookie, and nothing else, for a sign-in", async () => {
  server.cookies = ["privy-token"];
  expect(await seed()).toBe("signed-in");
});
