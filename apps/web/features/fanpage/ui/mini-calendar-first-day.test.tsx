// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { MiniCalendarEventDay } from "./celebrity-calendar";

afterEach(cleanup);

// A month whose 1st has an event must still start on its own weekday: that cell is the one that places the whole grid.
it("keeps the grid's start column when the first day of the month has an event", () => {
  const { container } = render(<MiniCalendarEventDay date="2026-12-01" today="2026-12-01" count={1} upcoming pressed={false} controls="list" label="1" style={{ gridColumnStart: 3 }} onClick={() => undefined} />);
  expect(container.querySelector("button")?.style.gridColumnStart).toBe("3");
});
