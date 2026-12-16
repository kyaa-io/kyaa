import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>, FanContentContainer: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/features/home/ui/home-notice-participation", () => ({ HomeNoticeParticipation: ({ slug, returnPath, reactions }: { slug: string; returnPath: string; reactions?: boolean }) => <section data-participation={slug} data-return={returnPath} data-reactions={String(reactions)} /> }));
vi.mock("./wave-like-donation", () => ({ WaveLikeDonation: ({ slug, returnPath }: { slug: string; returnPath: string }) => <section data-like={slug} data-return={returnPath} /> }));
vi.mock("@/components/fan-ui/fan-tabs", () => ({ FanTabs: ({ items }: { items: { key: string; label: string; href: string }[] }) => <nav>{items.map(item => <a key={item.key} href={item.href}>{item.label}</a>)}</nav> }));
vi.mock("./volunteer-form", () => ({ VolunteerForm: ({ state }: { state: string }) => <section data-form={state} /> }));
import { volunteerCopy } from "../copy";
import { WaveRoundHub, WaveVolunteerDetail } from "./wave-round-hub";

afterEach(cleanup);
describe("kyaa wave round hub", () => {
  it.each(["ko", "en"] as const)("shows the round-2 banner and the four-part notice to a guest in %s", locale => {
    const t = volunteerCopy[locale];
    const { container } = render(<WaveRoundHub locale={locale} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.noticeTitle);
    expect(t.noticeSections).toHaveLength(4);
    for (const section of t.noticeSections) {
      expect(screen.getByRole("heading", { level: 2, name: section.heading })).toBeTruthy();
      for (const line of section.lines) expect(screen.getByText(line)).toBeTruthy();
    }
    const banner = container.querySelector("[data-wave-banner] a")!;
    expect(banner.getAttribute("href")).toBe(`/kyaa-wave-fanpage?round=2&locale=${locale}`);
    expect(banner.querySelectorAll("a, button")).toHaveLength(0);
    expect(banner.textContent).toContain(t.bannerAction);
    expect(banner.querySelector("source")?.getAttribute("srcset")).toContain("round2-play-table-wide");
    expect(banner.querySelector("img")?.getAttribute("src")).toContain("round2-play-table-tall");
    expect(container.querySelector("[data-form]")).toBeNull();
    expect(screen.getAllByRole("link").filter(link => link.getAttribute("href")?.includes("round=1"))).not.toHaveLength(0);
  });
});

describe("kyaa wave round-2 event page", () => {
  it.each(["ko", "en"] as const)("puts the like count above the notices and form in %s", locale => {
    const t = volunteerCopy[locale];
    const { container } = render(<WaveVolunteerDetail locale={locale} formState="open" participation />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.title);
    for (const item of t.noticeItems) expect(screen.getByText(item)).toBeTruthy();
    const like = container.querySelector("[data-like]")!, notices = container.querySelector("[data-volunteer-notices]")!, form = container.querySelector("[data-form]")!;
    expect(like.getAttribute("data-return")).toBe("/kyaa-wave-fanpage?round=2");
    expect(like.compareDocumentPosition(notices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notices.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const participation = container.querySelector("[data-participation]")!;
    expect(participation.getAttribute("data-return")).toBe("/kyaa-wave-fanpage?round=2");
    expect(participation.getAttribute("data-reactions")).toBe("false");
  });
  it.each([["open", volunteerCopy.ko.open], ["closed", volunteerCopy.ko.closedTag], ["soon", null]] as const)("matches the status tag to the form state %s", (state, tag) => {
    render(<WaveVolunteerDetail locale="ko" formState={state} participation={false} />);
    for (const label of [volunteerCopy.ko.open, volunteerCopy.ko.closedTag]) expect(screen.queryAllByText(label)).toHaveLength(label === tag ? 1 : 0);
  });
  it("hides likes and comments until the round-2 notice is published", () => {
    const { container } = render(<WaveVolunteerDetail locale="ko" formState="soon" participation={false} />);
    expect(container.querySelector("[data-participation]")).toBeNull();
    expect(container.querySelector("[data-like]")).toBeNull();
    expect(container.querySelector("[data-form]")?.getAttribute("data-form")).toBe("soon");
  });
});
