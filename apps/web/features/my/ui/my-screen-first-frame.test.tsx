import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SESSION_HINT_KEY } from "@/features/auth/client/session-hint";
import { GroupsReleaseProvider } from "@/features/groups/ui/groups-release";
import { MyScreen } from "./my-screen";

const auth = vi.hoisted(() => ({ ready: false, authenticated: false, user: undefined as { id: string } | undefined }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ...auth, getAccessToken: async () => null }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true }) }));
vi.mock("@/components/fan-ui/use-owned-fan-resource", () => ({ useOwnedFanResource: () => ({ state: { status: "loading" }, retry: vi.fn() }) }));
vi.mock("@/features/profile/ui/use-avatar", () => ({ useAvatar: () => ({ state: { status: "loading" } }) }));
vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, FanContentContainer: ({ children }: { children: React.ReactNode }) => <main>{children}</main>, fanUtilityCanvasClassName: "" }));

afterEach(() => { auth.ready = false; auth.authenticated = false; auth.user = undefined; localStorage.clear(); vi.unstubAllGlobals(); });

const view = (signedOutHint: boolean) => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  const element = () => <GroupsReleaseProvider enabled><MyScreen locale="ko" signedOutHint={signedOutHint} /></GroupsReleaseProvider>;
  const rendered = render(element());
  return { ...rendered, again: () => rendered.rerender(element()) };
};
const cover = (container: HTMLElement) => container.querySelector('img[src="/images/passport/passport-cover-closed.webp"]');

it("draws the signed-out view before the sign-in check and keeps the same elements after it", () => {
  const { container, again } = view(true);
  const before = cover(container);
  expect(before).not.toBeNull();
  expect(screen.queryByRole("link", { name: "알림" })).not.toBeInTheDocument();
  auth.ready = true;
  again();
  expect(cover(container)).toBe(before);
});

it("keeps the member skeleton before the check when the server saw a sign-in cookie", () => {
  const { container } = view(false);
  expect(cover(container)).toBeNull();
  expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
});

it("keeps the member skeleton when this browser remembers a session the server did not see", () => {
  localStorage.setItem(SESSION_HINT_KEY, "1");
  const { container } = view(true);
  expect(cover(container)).toBeNull();
});

it("never shows the signed-out view to a signed-in member, whatever the hint says", () => {
  auth.ready = true; auth.authenticated = true; auth.user = { id: "owner-a" };
  const { container } = view(true);
  expect(cover(container)).toBeNull();
});
