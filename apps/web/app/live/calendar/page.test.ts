import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/live/ui/live-calendar-screen", () => ({ LiveCalendarScreen: () => null }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({}) }));
vi.mock("@/server/content/published-content-repository", () => ({ createPublishedContentRepositoryFromEnvironment: () => ({}) }));
vi.mock("@/server/g3/live-calendar-repository", () => ({ createLiveCalendarRepositoryFromEnvironment: () => ({}) }));
vi.mock("@/server/g3/live-event-repository", () => ({ createLiveEventRepositoryFromEnvironment: () => ({}) }));

import { generateMetadata } from "./page";

const meta = async (query: Record<string, string | undefined>) => await generateMetadata({ searchParams: Promise.resolve(query) }) as { robots: unknown; alternates: { canonical: string } };

it("keeps every month and creator selection of the calendar out of search, with one canonical address per language", async () => {
  for (const query of [{ locale: "ko" }, { locale: "ko", month: "2030-02" }, { locale: "ko", month: "2030-03", celebrity: "changha" }]) {
    const value = await meta(query);
    expect(value.robots).toEqual({ index: false, follow: true });
    expect(value.alternates.canonical).toMatch(/\/live\/calendar\?locale=ko$/);
  }
});
