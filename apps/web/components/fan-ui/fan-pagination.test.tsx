import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FanPagination, pageBlock } from "./fan-pagination";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const shown = (container: HTMLElement) => [...container.querySelectorAll("button")].map(button => button.textContent);
const pager = (page: number, pageCount: number, onPage = vi.fn()) => render(<FanPagination page={page} pageCount={pageCount} onPage={onPage} locale="ko" label="게시판" />);

describe("FanPagination", () => {
  it("cuts the fixed block at the last page and never hides the current page", () => {
    expect(pageBlock(1, 3, 10)).toEqual([1, 2, 3]);
    expect(pageBlock(2, 3, 10)).toEqual([1, 2, 3]);
    expect(pageBlock(10, 23, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(pageBlock(23, 23, 10)).toEqual([21, 22, 23]);
    expect(pageBlock(6, 23, 5)).toEqual([6, 7, 8, 9, 10]);
    expect(pageBlock(3, 1, 10)).toEqual([1, 2, 3]);
  });

  it("shows 이전·다음 only when there is another block, and opens its nearest page", () => {
    const onPage = vi.fn();
    const first = pager(1, 23, onPage);
    expect(shown(first.container)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "다음"]);
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(onPage).toHaveBeenLastCalledWith(11);
    cleanup();
    const last = pager(22, 23, onPage);
    expect(shown(last.container)).toEqual(["이전", "21", "22", "23"]);
    fireEvent.click(screen.getByRole("button", { name: "이전" }));
    expect(onPage).toHaveBeenLastCalledWith(20);
  });

  it("marks only the current page and ignores a click on it", () => {
    const onPage = vi.fn();
    const { container } = pager(2, 3, onPage);
    expect(container.querySelectorAll("[aria-current]")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(onPage).not.toHaveBeenCalled();
    expect(screen.getByRole("navigation", { name: "게시판" })).toBeInTheDocument();
  });

  it("uses blocks of five below 768px", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const { container } = pager(7, 23);
    expect(shown(container)).toEqual(["이전", "6", "7", "8", "9", "10", "다음"]);
  });

  it("keeps the words below 768px only where they fit; longer languages get arrows with the same names", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const onPage = vi.fn();
    const { container } = render(<FanPagination page={7} pageCount={23} onPage={onPage} locale="fr" label="Forum" />);
    expect(shown(container)).toEqual(["", "6", "7", "8", "9", "10", ""]);
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(onPage).toHaveBeenLastCalledWith(11);
    expect(screen.getByRole("button", { name: "Précédent" })).toBeInTheDocument();
  });
});
