import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { home as copy } from "@/features/chemi/i18n/locales/ko/chemi.json";
import { GameStatusChip } from "./game-status-chip";
import { spoken } from "@/components/fan-ui/spoken-text";
import { clearResources } from "@/components/fan-ui/resource-cache";

vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ ready: true, authenticated: true, user: { id: "fan" }, getAccessToken: async () => "token" }),
}));

afterEach(() => { vi.unstubAllGlobals(); clearResources(); });

it.each([
  [{ freeRemaining: 2, extraRemaining: 3, extraCost: 20 }, "무료 2판 남음"],
  [{ freeRemaining: 0, extraRemaining: 3, extraCost: 20 }, "추가 판 20 마일리지"],
  [{ freeRemaining: 0, extraCost: 100 }, "추가 판 100 마일리지"],
  [{ freeRemaining: 0, extraCost: 1000 }, "추가 판 1,000 마일리지"],
])("shows a short chip for the account's lobby %o", async (lobby, label) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(lobby)));
  render(<GameStatusChip game="pair" locale="ko" copy={copy} />);
  expect(await screen.findByText(spoken(label))).toBeVisible();
});

it("reuses the lobby it already read when the chip is mounted again", async () => {
  const fetcher = vi.fn(async () => Response.json({ freeRemaining: 2, extraCost: 20 }));
  vi.stubGlobal("fetch", fetcher);
  const first = render(<GameStatusChip game="pair" locale="ko" copy={copy} />);
  expect(await screen.findByText(spoken("무료 2판 남음"))).toBeVisible();
  first.unmount();
  render(<GameStatusChip game="pair" locale="ko" copy={copy} />);
  expect(screen.getByText(spoken("무료 2판 남음"))).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("asks the read-only chip action so the entrance never marks last week's result as seen", async () => {
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ freeRemaining: 2, extraCost: 20 }));
  vi.stubGlobal("fetch", fetcher);
  render(<GameStatusChip game="run" locale="ko" copy={copy} />);
  expect(await screen.findByText(spoken("무료 2판 남음"))).toBeVisible();
  expect(fetcher.mock.calls[0][0]).toBe("/api/chemi/games?game=run");
  expect(JSON.parse(String(fetcher.mock.calls[0][1].body))).toEqual({ action: "chip" });
});
