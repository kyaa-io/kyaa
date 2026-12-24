import { render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
// A finger on a link to the login page starts the SDK download before the page needs it (IMPROVE-PERF-PRIVY-DEFER-1224). The mock factory runs when the module is first fetched.
const fetched = vi.hoisted(() => ({ count: 0 }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/locale-provider", () => ({ useAppLocale: () => ({ locale: "ko" }) }));
vi.mock("./privy-backend.island", () => ({ AuthBootProvider: ({ children }: { children: ReactNode }) => children, usePrivy: () => ({ ready: true, authenticated: false, user: null, getAccessToken: async () => null, logout: async () => {}, linkEmail: () => {} }), useUser: () => ({ refreshUser: vi.fn() }), useCreateWallet: () => ({ createWallet: vi.fn() }), useLogin: () => ({ login: vi.fn() }), useLoginWithOAuth: () => ({ initOAuth: vi.fn(), loading: false, state: { status: "initial" } }) }));
vi.mock("./privy-sdk-island", () => { fetched.count += 1; return { default: () => null, PrivyIsland: () => null }; });
vi.mock("./privy-avatar-session-bridge", () => ({ PrivyAvatarSessionBridge: ({ children }: { children: ReactNode }) => children }));
vi.mock("./fan-session-keeper", () => ({ FanSessionKeeper: () => null }));
import Root from "./privy-root.island";

it("starts the download on a touch of a login link, not of another link, and not before", async () => {
  const view = render(<Root appId="app" appleLoginEnabled={false} testAccountLoginEnabled={false} sdkWanted={false}><a href="/my">my</a><a href="/login?locale=ko">login</a></Root>);
  const [other, login] = [...view.container.querySelectorAll("a")];
  await waitFor(() => expect(document.querySelector("a")).not.toBeNull());
  other!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fetched.count).toBe(0);
  login!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  await waitFor(() => expect(fetched.count).toBe(1));
});
