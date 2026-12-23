import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { clearResources } from "@/components/fan-ui/resource-cache";
import { GrowthRanking } from "./ranking";

const auth = vi.hoisted(() => ({ ready: true, authenticated: true, getAccessToken: async () => "token", user: { id: "me" } }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth }));

const row = (place: number, name: string, mine = false, gap: number | null = null) =>
  ({ place, name, avatar: null, score: 150 - place * 10, total: 150 - place * 10, mine, gap });
const serve = (rows: unknown[]) => vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => rows }));

afterEach(() => {
  cleanup();
  clearResources();
  vi.unstubAllGlobals();
});

it("marks my row below the top three as a highlighted row with the gap inside it and no separate title line", async () => {
  serve([row(1, "가"), row(2, "나"), row(3, "다"), row(4, "화이팅", true, 11)]);
  render(<GrowthRanking character="changha" locale="ko" />);
  const name = await screen.findByText("화이팅");
  const mine = name.closest("[data-me]")!;
  expect(mine.textContent).toContain("앞 순위까지 11 EXP");
  expect(document.querySelectorAll("[data-me]")).toHaveLength(1);
  expect(screen.queryByText(/내 순위/)).toBeNull();
});

it("highlights my row in place when I am in the top three, and shows nothing extra when unranked", async () => {
  serve([row(1, "가"), row(2, "나", true, 4), row(3, "다")]);
  render(<GrowthRanking character="changha" locale="ko" />);
  const mine = (await screen.findByText("나")).closest("[data-me]")!;
  expect(mine.textContent).toContain("앞 순위까지 4 EXP");
  expect(screen.getAllByText("나")).toHaveLength(1);
  cleanup();
  clearResources();
  serve([row(1, "가"), row(2, "나"), row(3, "다")]);
  render(<GrowthRanking character="elina" locale="en" />);
  await screen.findByText("가");
  expect(document.querySelector("[data-me]")).toBeNull();
  expect(screen.queryByText(/My rank/)).toBeNull();
});
