// @vitest-environment jsdom
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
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
  // 판정 예: 2025-11-28 댓글을 2026-12-08 에 연다.
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-08T03:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  const full = (value: string, locale: string) => new Intl.DateTimeFormat(locale, {calendar: "gregory", dateStyle: "medium", timeStyle: "short", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone}).format(new Date(value));
  const lastYear = "2025-11-28T06:30:00Z", thisYear = "2026-11-28T06:30:00Z", recent = "2026-12-08T01:00:00Z";
  // 보이는 글자: aria-hidden 짧은 글자. 읽히는 글자: 숨긴 전체 시각.
  const shown = (root: ParentNode) => root.querySelector("time > [aria-hidden=true]")!.textContent;
  const spoken = (root: ParentNode) => root.querySelector("time > :not([aria-hidden])")!.textContent;
  const text = (html: string) => { const box = document.createElement("div"); box.innerHTML = html; return shown(box); };

  it("shows the right label on the very first render of a list drawn in the browser", () => {
    for (const [value, label] of [[lastYear, "25.11.28"], [thisYear, "11/28"], [recent, "2시간"]]) {
      const {container, unmount} = render(<CommentTime value={value} locale="ko" />);
      const node = container.querySelector("time")!;
      expect(shown(container)).toBe(label);
      expect(node.getAttribute("datetime")).toBe(value);
      expect(node.getAttribute("title")).toBe(full(value, "ko"));
      unmount();
    }
  });
  it("never writes a date without its year into server HTML", () => {
    expect(text(renderToString(<CommentTime value={lastYear} locale="ko" />))).toBe("25.11.28");
    expect(text(renderToString(<CommentTime value={thisYear} locale="ko" />))).toBe("26.11.28");
    expect(text(renderToString(<CommentTime value={recent} locale="ko" />))).toBe("26.12.08");
    expect(text(renderToString(<CommentTime value={lastYear} locale="en" />))).toBe("11/28/25");
    expect(text(renderToString(<CommentTime value={lastYear} locale="ru" />))).toBe("28.11.25");
  });
  it("takes over server HTML without a hydration mismatch and then shortens the label", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [value, first, after] of [[lastYear, "25.11.28", "25.11.28"], [thisYear, "26.11.28", "11/28"], [recent, "26.12.08", "2시간"]]) {
      const container = document.body.appendChild(document.createElement("div"));
      container.innerHTML = renderToString(<CommentTime value={value} locale="ko" />);
      expect(shown(container)).toBe(first);
      const {unmount} = render(<CommentTime value={value} locale="ko" />, {container, hydrate: true});
      expect(shown(container)).toBe(after);
      expect(spoken(container)).toBe(full(value, "ko"));
      expect(container.querySelector("time")!.getAttribute("title")).toBe(full(value, "ko"));
      unmount(); container.remove();
    }
    expect(errors).not.toHaveBeenCalled();
  });
  // FB-1207 R9: 화면 읽기는 "25.11.28" 대신 전체 시각을 한 번만 읽는다. 숨긴 글자는 이름 줄 폭을 늘리지 않는 공용 srOnly 를 쓴다.
  it("reads the full time to a screen reader once and hides the short label from it", () => {
    for (const locale of ["ko", "en", "ru"] as const) {
      for (const value of [lastYear, thisYear, recent]) {
        const {container, unmount} = render(<CommentTime value={value} locale={locale} />);
        const time = container.querySelector("time")!;
        expect(time.children).toHaveLength(2);
        const [short, long] = [...time.children];
        expect(short.getAttribute("aria-hidden")).toBe("true");
        expect(short.textContent).not.toBe(full(value, locale));
        expect(long.hasAttribute("aria-hidden")).toBe(false);
        expect(long.className).toContain("srOnly");
        expect(long.textContent).toBe(full(value, locale));
        expect(screen.getByText(full(value, locale))).toBe(long);
        unmount();
      }
    }
    const css = readFileSync(resolve(process.cwd(), "components/fan-ui/fan-number.module.css"), "utf8");
    expect(css).toMatch(/\.srOnly \{[^}]*position:\s*absolute;[^}]*width:\s*1px;[^}]*overflow:\s*hidden;[^}]*clip:\s*rect\(0 0 0 0\)/);
  });
});
