import { expect, it, vi } from "vitest";
import type { ReactElement } from "react";

vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: ({ children }: { children: unknown }) => children, FanContentContainer: ({ children }: { children: unknown }) => children }));
vi.mock("@/features/certification/ui/certification-panel", () => ({ CertificationPanel: () => null }));
import CertificationPage from "./page";

// The element tree is read without rendering: FanAppFrame > FanContentContainer > CertificationPanel.
async function panelProps(search: { locale?: string; tab?: string }) {
  const frame = await CertificationPage({ params: Promise.resolve({ slug: "elina" }), searchParams: Promise.resolve(search) }) as ReactElement<{ children: ReactElement<{ children: ReactElement<{ initialTab: string }> }> }>;
  return frame.props.children.props.children.props;
}

it("opens the history tab by default and the 인증 list tab when a link asks for it (the share-proof link, 12/24)", async () => {
  expect((await panelProps({})).initialTab).toBe("history");
  expect((await panelProps({ tab: "history" })).initialTab).toBe("history");
  expect((await panelProps({ tab: "missions" })).initialTab).toBe("missions");
});
