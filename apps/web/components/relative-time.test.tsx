// @vitest-environment jsdom
import {renderToString} from "react-dom/server";
import {render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {CommentTime, RelativeTime} from "./relative-time";

describe("RelativeTime", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-04T03:00:00Z")); });
  afterEach(() => vi.useRealTimers());
  it("renders the absolute time on the server and relative time after mount", () => {
    const value = "2026-11-04T01:00:00Z";
    expect(renderToString(<RelativeTime value={value} locale="en" />)).toContain("Nov 4, 2026");
    render(<RelativeTime value={value} locale="en" />);
    const node = screen.getByText("2 hours ago");
    expect(node.tagName).toBe("TIME");
    expect(node.getAttribute("datetime")).toBe(value);
    expect(node.getAttribute("title")).toBe(new Intl.DateTimeFormat("en", {calendar: "gregory", dateStyle: "medium", timeStyle: "short", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone}).format(new Date(value)));
  });
  it("keeps the absolute date at seven days or more", () => {
    render(<RelativeTime value="2026-10-28T03:00:00Z" locale="ko" />);
    expect(screen.getByText(/2026/).getAttribute("title")).toBeTruthy();
  });
  it("uses the visitor zone after mount for an older post", () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    render(<RelativeTime value="2026-10-27T03:00:00Z" locale="en" />);
    const expected = new Intl.DateTimeFormat("en", {calendar: "gregory", dateStyle: "medium", timeStyle: "short", timeZone: zone}).format(new Date("2026-10-27T03:00:00Z"));
    expect(screen.getByText(expected).getAttribute("title")).toBe(expected);
  });
});

describe("CommentTime", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-04T03:00:00Z")); });
  afterEach(() => vi.useRealTimers());
  const full = (value: string, locale: string) => new Intl.DateTimeFormat(locale, {calendar: "gregory", dateStyle: "medium", timeStyle: "short", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone}).format(new Date(value));
  it("shows the short numeric date of an old comment and keeps the full time in title", () => {
    const value = "2025-11-28T06:30:00Z";
    render(<CommentTime value={value} locale="ko" />);
    const node = screen.getByText("25.11.28");
    expect(node.tagName).toBe("TIME");
    expect(node.getAttribute("datetime")).toBe(value);
    expect(node.getAttribute("title")).toBe(full(value, "ko"));
  });
  it("renders the date on the server and the short relative time after mount within seven days", () => {
    const value = "2026-11-04T01:00:00Z";
    expect(renderToString(<CommentTime value={value} locale="ko" />)).toContain("11/4");
    render(<CommentTime value={value} locale="ko" />);
    expect(screen.getByText("2시간").getAttribute("title")).toBe(full(value, "ko"));
  });
});
