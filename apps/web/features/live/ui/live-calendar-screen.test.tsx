import { participationCopy } from "@/i18n/catalogs/features__schedules__ui__participation";
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LiveCalendarScreen } from "./live-calendar-screen";
const { scheduleMonth } = vi.hoisted(() => ({ scheduleMonth: vi.fn((..._args: unknown[]): { status: "ready" | "error" | "loading"; items: never[]; retry: () => undefined } => ({ status: "ready", items: [], retry: () => undefined })) }));
vi.mock("@/features/schedules/ui/use-schedule-month", () => ({ useScheduleMonth: (...args: unknown[]) => scheduleMonth(...args) }));

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({ ...await importOriginal<typeof import("next/navigation")>(), useRouter: () => router }));

const auth = vi.hoisted(() => ({ authenticated: false, getAccessToken: vi.fn() }));
vi.mock("@/features/auth/client/auth-fallback", () => ({
  usePrivy: () => ({ ready: true, authenticated: auth.authenticated, getAccessToken: auth.getAccessToken }),
}));

const events = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "kara-live",
    startsAt: "2026-09-15T11:00:00.000Z",
    effectiveStatus: "scheduled" as const,
    title: "KARA LIVE",
    celebrity: { name: "KARA", image: "/images/kara.jpg" },
    reservationState: null,
    hasBenefit: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    slug: "elina-live",
    startsAt: "2026-09-15T12:00:00.000Z",
    effectiveStatus: "live" as const,
    title: "ELINA LIVE",
    celebrity: { name: "ELINA", image: "/images/elina.jpg" },
    reservationState: "reserved" as const,
    hasBenefit: true,
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    slug: "ended-live",
    startsAt: "2026-09-16T11:00:00.000Z",
    effectiveStatus: "ended" as const,
    title: "ENDED LIVE",
    celebrity: { name: "KARA", image: "/images/kara.jpg" },
    reservationState: "not_reserved" as const,
    hasBenefit: false,
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    slug: "cancelled-live",
    startsAt: "2026-09-17T11:00:00.000Z",
    effectiveStatus: "cancelled" as const,
    title: "CANCELLED LIVE",
    celebrity: { name: "ELINA", image: "/images/elina.jpg" },
    reservationState: null,
    hasBenefit: null,
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    slug: "kara-after-talk",
    startsAt: "2026-09-15T13:00:00.000Z",
    effectiveStatus: "scheduled" as const,
    title: "KARA AFTER TALK",
    celebrity: { name: "KARA", image: "/images/kara.jpg" },
    reservationState: "not_reserved" as const,
    hasBenefit: false,
  },
  {
    id: "66666666-6666-4666-8666-666666666666",
    slug: "elina-after-party",
    startsAt: "2026-09-15T14:00:00.000Z",
    effectiveStatus: "scheduled" as const,
    title: "ELINA AFTER PARTY",
    celebrity: { name: "ELINA", image: "/images/elina.jpg" },
    reservationState: "not_reserved" as const,
    hasBenefit: false,
  },
];

const calendar = {
  month: "2026-09",
  timeZone: "Asia/Seoul" as const,
  days: Array.from({ length: 30 }, (_, index) => {
    const date = `2026-09-${String(index + 1).padStart(2, "0")}`;
    const eventsForDay = date === "2026-09-15"
      ? [events[0]!, events[1]!, events[4]!, events[5]!]
      : date === "2026-09-16"
        ? events.slice(2, 3)
        : date === "2026-09-17"
          ? events.slice(3, 4)
          : [];
    return { date, events: eventsForDay };
  }),
};

const celebrities = [
  { slug: "kara", name: "KARA", image: "/images/kara.jpg" },
  { slug: "elina", name: "ELINA", image: "/images/elina.jpg" },
];

const eventMetadata = [
  { eventSlug: "kara-live", celebritySlug: "kara", platforms: ["youtube", "instagram"] as const },
  { eventSlug: "elina-live", celebritySlug: "elina", platforms: ["tiktok"] as const },
  { eventSlug: "ended-live", celebritySlug: "kara", platforms: ["youtube"] as const },
  { eventSlug: "cancelled-live", celebritySlug: "elina", platforms: ["instagram"] as const },
  { eventSlug: "kara-after-talk", celebritySlug: "kara", platforms: ["youtube"] as const },
  { eventSlug: "elina-after-party", celebritySlug: "elina", platforms: ["instagram"] as const },
];

function renderCalendar(locale: "ko" | "en" = "ko", initialCelebritySlugs: readonly string[] = []) {
  return render(<LiveCalendarScreen
    locale={locale}
    initialCalendar={calendar}
    celebrities={celebrities}
    eventMetadata={eventMetadata}
    initialCelebritySlugs={initialCelebritySlugs}
  />);
}

describe("LIVE calendar screen", () => {
  beforeEach(() => {
    // 달력 자료는 2026년 9월이다. 상태가 시각 기준이라 그 달 안의 시각으로 고정한다.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-01T09:00:00+09:00"));
    auth.authenticated = false;
    auth.getAccessToken.mockReset().mockResolvedValue("token");
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps a month beyond an empty far month reachable for people while only near months are crawlable links", () => {
    const farEmpty = { ...calendar, month: "2027-04", days: [] };
    const view = render(<LiveCalendarScreen locale="ko" initialCalendar={farEmpty} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]} />);
    // Today is 2026-09: April 2027 is far and empty. Going back toward today stays a link, going on is not a link in the HTML but still opens the month.
    expect(screen.getByRole("link", { name: /이전/ })).toHaveAttribute("rel", "nofollow");
    expect(screen.queryByRole("link", { name: /다음/ })).not.toBeInTheDocument();
    const next = screen.getByRole("button", { name: /다음/ });
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(router.push).toHaveBeenCalledWith("/live/calendar?month=2027-05&locale=ko");
    view.unmount();
  });

  it("leaves an unlisted creator out of the filter chips unless a link already selected it", () => {
    const view = render(<LiveCalendarScreen locale="ko" initialCalendar={calendar} celebrities={celebrities} unlistedSlugs={["elina"]} eventMetadata={eventMetadata} initialCelebritySlugs={[]} />);
    expect(screen.getByRole("button", { name: "KARA" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ELINA" })).not.toBeInTheDocument();
    view.unmount();
    render(<LiveCalendarScreen locale="ko" initialCalendar={calendar} celebrities={celebrities} unlistedSlugs={["elina"]} eventMetadata={eventMetadata} initialCelebritySlugs={["elina"]} />);
    expect(screen.getByRole("button", { name: "ELINA" })).toHaveAttribute("aria-pressed", "true");
  });

  it.each(["scheduled", "live", "ended", "cancelled"] as const)("marks only actionable mobile dates for %s events", (status) => {
    const { container } = render(<LiveCalendarScreen locale="ko" initialCelebritySlugs={[]} initialCalendar={{ ...calendar, days: calendar.days.map(day => ({ ...day, events: day.date === "2026-09-15" ? [{ ...events[0]!, effectiveStatus: status }] : [] })) }} celebrities={celebrities} eventMetadata={eventMetadata} />);
    const date = container.querySelector('[data-calendar-date="2026-09-15"]');
    if (status === "scheduled" || status === "live") expect(date).toHaveAttribute("data-upcoming-day", "true");
    else expect(date).not.toHaveAttribute("data-upcoming-day");
    expect(container.querySelector('[data-calendar-date="2026-09-01"]')).not.toHaveAttribute("data-upcoming-day");
    fireEvent.click(screen.getByRole("button", { name: "ELINA" }));
    expect(date).not.toHaveAttribute("data-upcoming-day");
  });

  it("selects a mobile date without removing the desktop month's events and can clear it", () => {
    renderCalendar();
    const date = screen.getByRole("button", { name: /2026년 9월 15일.*일정 4/ });
    fireEvent.click(date);
    expect(date).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("group", { name: /2026년 9월 16일/ })).toHaveAttribute("data-mobile-hidden", "true");
    expect(screen.getByRole("article", { name: "ENDED LIVE" })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "전체 보기" }).find(button => !button.hasAttribute("aria-haspopup"))!);
    expect(date).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("group", { name: /2026년 9월 16일/ })).not.toHaveAttribute("data-mobile-hidden");
  });

  it("announces and scrolls an intentional mobile selection without moving pointer focus", () => {
    const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 1;
    });
    const date = renderCalendar().container.querySelector<HTMLButtonElement>('[data-calendar-date="2026-09-15"]')!;
    const heading = screen.getByRole("heading", { name: "일정 6" });
    const scroll = vi.fn();
    heading.scrollIntoView = scroll;

    fireEvent.click(date, { detail: 1 });

    expect(screen.getByRole("heading", { name: /2026년 9월 15일.*일정 4/ })).toBe(heading);
    expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(heading).not.toHaveFocus();
    frame.mockRestore();
  });

  it("focuses the result for keyboard activation and respects reduced motion", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 1;
    });
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const date = renderCalendar().container.querySelector<HTMLButtonElement>('[data-calendar-date="2026-09-15"]')!;
    const heading = screen.getByRole("heading", { name: "일정 6" });
    const scroll = vi.fn();
    heading.scrollIntoView = scroll;

    date.focus();
    fireEvent.click(date, { detail: 0 });

    expect(heading).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
  });

  it("does not scroll or move focus when only the responsive breakpoint changes", () => {
    let mobileMatches = true;
    let mobileChange: ((event: MediaQueryListEvent) => void) | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 1;
    });
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      get matches() { return query === "(max-width: 63.99rem)" ? mobileMatches : false; },
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn((_type, listener) => {
        if (query === "(max-width: 63.99rem)" && typeof listener === "function") mobileChange = listener;
      }),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const date = renderCalendar().container.querySelector<HTMLButtonElement>('[data-calendar-date="2026-09-15"]')!;
    const heading = screen.getByRole("heading", { name: "일정 6" });
    const scroll = vi.fn();
    heading.scrollIntoView = scroll;
    fireEvent.click(date, { detail: 1 });
    scroll.mockClear();

    mobileMatches = false;
    act(() => mobileChange?.({ matches: false } as MediaQueryListEvent));

    expect(scroll).not.toHaveBeenCalled();
    expect(heading).not.toHaveFocus();
  });

  it.each([0, 1, 2, 5, 10])("keeps all %i events reachable after a mobile date selection", (count) => {
    const selectedEvents = Array.from({ length: count }, (_, index) => ({
      ...events[index % events.length]!,
      id: `calendar-event-${index}`,
      slug: `calendar-event-${index}`,
      title: `Calendar event ${index + 1}`,
    }));
    const selectedCalendar = {
      ...calendar,
      days: calendar.days.map((day) => ({
        ...day,
        events: day.date === "2026-09-15" ? selectedEvents : [],
      })),
    };
    render(<LiveCalendarScreen locale="en" initialCalendar={selectedCalendar} celebrities={celebrities} eventMetadata={[]} initialCelebritySlugs={[]} />);

    fireEvent.click(screen.getByRole("button", { name: new RegExp(`September 15, 2026.*Schedules ${count}`) }), { detail: 1 });

    expect(screen.getByRole("heading", { name: new RegExp(`September 15, 2026.*Schedules ${count}`) })).toBeInTheDocument();
    expect(screen.queryAllByRole("article")).toHaveLength(count);
    if (count === 0) expect(screen.getAllByText("No items yet.").length).toBeGreaterThan(0);
  });

  it("updates mobile date counts with multi-creator filters and resets the date when filters change", () => {
    renderCalendar();
    fireEvent.click(screen.getByRole("button", { name: /2026년 9월 15일.*일정 4/ }));
    fireEvent.click(screen.getByRole("button", { name: "KARA" }));
    expect(screen.getByRole("button", { name: /2026년 9월 15일.*일정 2/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("article", { name: "ELINA LIVE" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ELINA" }));
    expect(screen.getByRole("button", { name: /2026년 9월 15일.*일정 4/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /2026년 9월 1일.*일정 0/ }));
    expect(screen.getByRole("button", { name: /2026년 9월 1일.*일정 0/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "전체 셀럽 일정" }));
    expect(screen.getByRole("button", { name: /2026년 9월 1일.*일정 0/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("renders every status and multiple Creators on one KST date with detail links", () => {
    const { container } = renderCalendar();

    expect(screen.getByRole("heading", { name: /2026.*9월/ })).toBeInTheDocument();
    const day = screen.getByRole("group", { name: /2026년 9월 15일/ });
    expect(within(day).getAllByText("KARA")[0]).toBeInTheDocument();
    expect(within(day).getAllByText("ELINA")[0]).toBeInTheDocument();
    expect(screen.getAllByText("예정")[0]).toBeInTheDocument();
    expect(screen.getByText("LIVE 중")).toBeInTheDocument();
    expect(screen.getByText("종료")).toBeInTheDocument();
    expect(screen.getByText("취소")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /KARA LIVE.*상세/ })).toHaveAttribute("href", "/live/kara-live?locale=ko");
    expect(container.querySelectorAll('[data-outside-month="true"]')).toHaveLength(5);
    expect(screen.getByRole("group", { name: /2026년 9월 1일/ })).not.toHaveAttribute("data-first-column");
    expect(screen.getByRole("group", { name: /2026년 9월 6일/ })).toHaveAttribute("data-first-column", "true");
  });

  it("does not invent a Benefit badge for null/false and shows it only for true", () => {
    renderCalendar();
    const kara = screen.getByRole("article", { name: "KARA LIVE" });
    const elina = screen.getByRole("article", { name: "ELINA LIVE" });
    const ended = screen.getByRole("article", { name: "ENDED LIVE" });
    expect(within(kara).queryByText(/Benefit/i)).not.toBeInTheDocument();
    expect(within(ended).queryByText(/Benefit/i)).not.toBeInTheDocument();
    expect(within(elina).getByText("Benefit")).toBeInTheDocument();
  });

  it("puts the month art between the arrows, the photos on the right, and the schedule heading with All LIVE below", () => {
    const { container } = renderCalendar("en");
    const head = container.querySelector("[data-calendar-head]")!;
    const heading = within(head as HTMLElement).getByRole("heading", { name: /KST/ });
    expect(heading.querySelector("[data-calendar-month-art]")).toBeInTheDocument();
    expect(head.querySelector("[data-calendar-art]")).toBeInTheDocument();
    expect(head.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(head as HTMLElement).queryByRole("link", { name: /All LIVE/i })).toBeNull();
  });

  it("draws the month at once while events load and hides every empty-month message", () => {
    const { container } = render(<LiveCalendarScreen locale="en" loading="Loading" initialCelebritySlugs={[]} celebrities={celebrities} eventMetadata={eventMetadata}
      initialCalendar={{ ...calendar, days: calendar.days.map(day => ({ ...day, events: [] })) }} />);
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent("Loading");
    expect(container.querySelector("section[aria-busy=true]")).toBeInTheDocument();
    expect(screen.queryByText(participationCopy("en").empty)).toBeNull();
    expect(container.querySelectorAll("[data-calendar-date]").length).toBeGreaterThan(27);
  });

  it("marks only reserved events and shows one reservation legend", () => {
    const { container } = renderCalendar("en");
    // 데스크톱 일정 머리와 모바일 일정 줄에 같은 링크가 하나씩 있고, CSS가 한 쪽만 보인다.
    for (const link of screen.getAllByRole("link", { name: /All LIVE/i })) expect(link).toHaveAttribute("href", "/live?locale=en");
    expect(screen.getAllByRole("link", { name: /All LIVE/i })).toHaveLength(2);
    expect(within(screen.getByRole("article", { name: "KARA LIVE" })).queryByText(/reserved/i)).not.toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "ELINA LIVE" })).getByText("Reserved")).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "ENDED LIVE" })).queryByText(/reserved/i)).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-live-reserved="true"]')).toHaveLength(1);
    expect(screen.getByText("My reservation")).toBeInTheDocument();
  });

  it("renders relative time only for a selected mobile date and the event dialog", () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
        matches: query === "(max-width: 63.99rem)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    const { container } = renderCalendar();
    expect(container.querySelector('[data-live-time]')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /2026년 9월 15일.*일정 4/ }));
    expect(container.querySelectorAll('[data-live-time]')).toHaveLength(4);

    fireEvent.click(within(screen.getByRole("group", { name: /2026년 9월 15일/ })).getByRole("button", { name: "전체 보기" }));
    expect(screen.getByRole("dialog").querySelectorAll('[data-live-time]')).toHaveLength(4);
    matchMedia.mockRestore();
  });

  it("preserves a creator entry filter, supports multi-select, and can return to every schedule", () => {
    renderCalendar("ko", ["kara"]);

    expect(screen.getByRole("button", { name: "KARA" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("article", { name: "KARA LIVE" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "ELINA LIVE" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /다음 달/ })).toHaveAttribute(
      "href",
      "/live/calendar?month=2026-10&locale=ko&celebrity=kara",
    );

    fireEvent.click(screen.getByRole("button", { name: "ELINA" }));
    expect(screen.getByRole("article", { name: "ELINA LIVE" })).toBeInTheDocument();
    expect(screen.getByText("2명 선택")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "전체 셀럽 일정" }));
    expect(screen.getByRole("button", { name: "전체 셀럽 일정" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("전체 보기")[0]).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "KARA LIVE" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "ELINA LIVE" })).toBeInTheDocument();
  });

  it("renders every platform icon for a simulcast-capable calendar event", () => {
    renderCalendar();
    expect(within(screen.getByRole("article", { name: "KARA LIVE" })).getByLabelText(
      "송출 플랫폼: YouTube, Instagram",
    )).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "ELINA LIVE" })).getByLabelText(
      "송출 플랫폼: TikTok",
    )).toBeInTheDocument();
  });

  it("browses crowded desktop dates with bounded controls and opens all events in a dialog", async () => {
    renderCalendar();
    const day = screen.getByRole("group", { name: /2026년 9월 15일/ });
    const current = () => day.querySelector('[data-current="true"]');
    expect(current()).toHaveAccessibleName("KARA LIVE");
    expect(within(day).getByRole("button", { name: "이전 일정" })).toBeDisabled();
    for (let index = 0; index < 3; index++) fireEvent.click(within(day).getByRole("button", { name: "다음 일정" }));
    expect(current()).toHaveAccessibleName("ELINA AFTER PARTY");
    expect(within(day).getByRole("button", { name: "다음 일정" })).toBeDisabled();
    fireEvent.click(within(day).getByRole("button", { name: "이전 일정" }));
    expect(current()).toHaveAccessibleName("KARA AFTER TALK");
    const trigger = within(day).getByRole("button", { name: "전체 보기" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByRole("article")).toHaveLength(4);
    expect(within(dialog).getByRole("link", { name: "ELINA AFTER PARTY 상세 보기" })).toHaveAttribute("href", "/live/elina-after-party?locale=ko");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await vi.waitFor(() => expect(trigger).toHaveFocus());
  });

  it("resets carousel selection with filters and omits controls on single or empty dates", () => {
    renderCalendar();
    const day = screen.getByRole("group", { name: /2026년 9월 15일/ });
    fireEvent.click(within(day).getByRole("button", { name: "다음 일정" }));
    fireEvent.click(screen.getByRole("button", { name: "KARA" }));
    expect(day.querySelector('[data-current="true"]')).toHaveAccessibleName("KARA LIVE");
    const single = screen.getByRole("group", { name: /2026년 9월 16일/ });
    expect(within(single).queryByRole("button")).not.toBeInTheDocument();
    const empty = screen.getByRole("group", { name: /2026년 9월 1일/ });
    expect(within(empty).queryByRole("button")).not.toBeInTheDocument();
  });

  it("closes the modal on close button, backdrop, and month replacement", () => {
    const view = renderCalendar("en");
    const open = () => fireEvent.click(screen.getAllByRole("button", { name: "View all" })[0]!);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    open();
    fireEvent.pointerDown(document.querySelector('[data-overlay-root]')!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    open();
    view.rerender(<LiveCalendarScreen locale="en" initialCalendar={{...calendar, month:"2026-10", days:[]}} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reads a link-selected unlisted creator by its own slug for schedules and the LIVE refresh", async () => {
    auth.authenticated = true;
    const request = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve({ ok: true, json: async () => calendar } as Response));
    vi.stubGlobal("fetch", request);
    scheduleMonth.mockClear();
    render(<LiveCalendarScreen locale="ko" initialCalendar={calendar} celebrities={celebrities} unlistedSlugs={["elina"]} eventMetadata={eventMetadata} initialCelebritySlugs={["elina"]} />);
    await waitFor(() => expect(request).toHaveBeenCalledWith("/api/live-events/calendar?month=2026-09&locale=ko&celebrity=elina", expect.anything()));
    expect(scheduleMonth).toHaveBeenCalledWith("2026-09", "ko", undefined, true);
    expect(scheduleMonth).toHaveBeenCalledWith("2026-09", "ko", ["elina"], true);
  });

  it("keeps the month schedules and no error state when only the linked creators' read fails", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => calendar }) as Response));
    scheduleMonth.mockImplementation((...args: unknown[]) => Array.isArray(args[2])
      ? { status: "error" as const, items: [], retry: () => undefined }
      : { status: "ready" as const, items: [], retry: () => undefined });
    try {
      const view = render(<LiveCalendarScreen locale="ko" initialCalendar={calendar} celebrities={celebrities} unlistedSlugs={["elina"]} eventMetadata={eventMetadata} initialCelebritySlugs={["elina"]} />);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      view.unmount();
      // Control: a failed month read still shows the error state.
      scheduleMonth.mockImplementation(() => ({ status: "error" as const, items: [], retry: () => undefined }));
      render(<LiveCalendarScreen locale="ko" initialCalendar={calendar} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]} />);
      expect(screen.getByRole("alert")).toBeInTheDocument();
    } finally {
      scheduleMonth.mockImplementation(() => ({ status: "ready" as const, items: [], retry: () => undefined }));
    }
  });

  it("reads every link-selected unlisted creator's schedules, not only the first", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => calendar }) as Response));
    scheduleMonth.mockClear();
    render(<LiveCalendarScreen locale="ko" initialCalendar={calendar} celebrities={celebrities} unlistedSlugs={["elina", "kara"]} eventMetadata={eventMetadata} initialCelebritySlugs={["kara", "elina"]} />);
    expect(scheduleMonth).toHaveBeenCalledWith("2026-09", "ko", ["kara", "elina"], true);
  });

  it("ignores an older authenticated refresh that resolves after the month changes", async () => {
    auth.authenticated = true;
    let resolveSeptember!: (response: Response) => void;
    const septemberResponse = new Promise<Response>((resolve) => { resolveSeptember = resolve; });
    const october = { ...calendar, month: "2026-10", days: [] };
    const request = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => String(input).includes("month=2026-09")
      ? septemberResponse
      : Promise.resolve({ ok: true, json: async () => october } as Response));
    vi.stubGlobal("fetch", request);

    const view = render(<LiveCalendarScreen locale="ko" initialCalendar={calendar} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]} />);
    await waitFor(() => expect(request).toHaveBeenCalledWith(
      "/api/live-events/calendar?month=2026-09&locale=ko",
      expect.objectContaining({ headers: { Authorization: "Bearer token" }, signal: expect.any(AbortSignal) }),
    ));
    const septemberSignal = request.mock.calls[0]?.[1]?.signal as AbortSignal;

    view.rerender(<LiveCalendarScreen locale="ko" initialCalendar={october} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]} />);
    await screen.findByRole("heading", { name: /2026.*10월/ });
    expect(septemberSignal.aborted).toBe(true);

    await act(async () => {
      resolveSeptember({ ok: true, json: async () => calendar } as Response);
      await septemberResponse;
    });
    expect(screen.getByRole("heading", { name: /2026.*10월/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /2026.*9월/ })).not.toBeInTheDocument();
  });
});

describe('group-scoped calendar embedding',()=>{
 it('omits the outer shell and cross-creator filter while retaining the scoped artist and month navigation',()=>{
  const {container}=render(<LiveCalendarScreen locale='ko' embedded groupScope={{celebritySlug:'kara',calendarPath:'/kara?tab=calendar'}} initialCalendar={calendar} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]}/>);
  expect(container.querySelector('main')).toBeNull();
  expect(screen.queryByRole('group',{name:'셀럽 일정 필터'})).not.toBeInTheDocument();
  expect(container.querySelector('[data-calendar-art-mode=kara]')).toBeInTheDocument();
  expect(screen.getByRole('link',{name:/다음 달/})).toHaveAttribute('href','/kara?tab=calendar&month=2026-10&locale=ko');
  expect(container.querySelectorAll('[aria-label="ELINA LIVE"]')).toHaveLength(0);
 });
});

it('retains an explicitly supplied source date selection without changing the default calendar state',()=>{const {container}=render(<LiveCalendarScreen locale='ko' embedded initialSelectedDate='2026-09-15' initialCalendar={calendar} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]}/>);expect(container.querySelector('button[data-calendar-date="2026-09-15"]')).toHaveAttribute('aria-pressed','true');});

it('sizes a low-resolution creator frame to the original and clears it when a larger original replaces it',()=>{
  const {container}=render(<LiveCalendarScreen locale='ko' initialCalendar={calendar} celebrities={celebrities} eventMetadata={eventMetadata} initialCelebritySlugs={[]}/>);
  const image=container.querySelector<HTMLImageElement>('[data-creator-image-frame] img')!;
  const frame=image.closest<HTMLElement>('[data-creator-image-frame]')!;
  Object.defineProperty(image,'naturalWidth',{value:32,configurable:true});Object.defineProperty(image,'naturalHeight',{value:32,configurable:true});
  fireEvent.load(image);
  expect(frame.style.width).toBe('32px');expect(frame.style.height).toBe('32px');
  Object.defineProperty(image,'naturalWidth',{value:800,configurable:true});Object.defineProperty(image,'naturalHeight',{value:1200,configurable:true});
  fireEvent.load(image);
  expect(frame.style.width).toBe('');expect(frame.style.height).toBe('');
});
