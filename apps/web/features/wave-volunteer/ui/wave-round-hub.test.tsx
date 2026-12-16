import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>, FanContentContainer: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/features/home/ui/home-notice-participation", () => ({ HomeNoticeParticipation: ({ slug, returnPath }: { slug: string; returnPath: string }) => <section data-participation={slug} data-return={returnPath} /> }));
vi.mock("@/components/fan-ui/fan-tabs", () => ({ FanTabs: ({ items }: { items: { key: string; label: string; href: string }[] }) => <nav>{items.map(item => <a key={item.key} href={item.href}>{item.label}</a>)}</nav> }));
vi.mock("./volunteer-form", () => ({ VolunteerForm: ({ state }: { state: string }) => <section data-form={state} /> }));
import { volunteerCopy } from "../copy";
import { WaveRoundHub } from "./wave-round-hub";

afterEach(cleanup);
describe("kyaa wave round hub", () => {
  it.each(["ko", "en"] as const)("shows round 2 to a guest in %s with the three notices above the form", locale => {
    const t = volunteerCopy[locale];
    const { container } = render(<WaveRoundHub locale={locale} formState="open" participation />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.title);
    for (const item of t.noticeItems) expect(screen.getByText(item)).toBeTruthy();
    expect(screen.getByText(t.placeName)).toBeTruthy();
    const notices = container.querySelector("[data-volunteer-notices]")!, form = container.querySelector("[data-form]")!;
    expect(notices.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector("[data-participation]")?.getAttribute("data-return")).toBe("/kyaa-wave-fanpage");
    expect(screen.getAllByRole("link").filter(link => link.getAttribute("href")?.includes("round=1"))).not.toHaveLength(0);
  });
  it("hides likes and comments until the round-2 notice is published", () => {
    const { container } = render(<WaveRoundHub locale="ko" formState="soon" participation={false} />);
    expect(container.querySelector("[data-participation]")).toBeNull();
    expect(container.querySelector("[data-form]")?.getAttribute("data-form")).toBe("soon");
  });
});
