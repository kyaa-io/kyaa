// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FanAvatarRail } from "./fan-avatar-rail";

afterEach(cleanup);

const items = [
  { key: "a", name: "이퓨", image: { src: "/images/avatars/star-pink.webp" }, onSelect: vi.fn() },
  { key: "b", name: "엘리나", image: { src: "/images/avatars/heart-pink.webp" }, count: 3, onSelect: vi.fn() },
] as const;

it("shows the round face with the name under it and marks the chosen item", () => {
  render(<FanAvatarRail locale="ko" label="아티스트" items={items} current="b" />);
  const rail = screen.getByRole("list", { name: "아티스트" });
  expect(rail).toHaveAttribute("data-names");
  expect(screen.getByRole("button", { name: /이퓨/ })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: /엘리나/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("이퓨")).toBeVisible();
  expect(screen.getByText("3")).toBeInTheDocument();
});

it("selects by click and links by href", () => {
  const onSelect = vi.fn();
  render(<FanAvatarRail locale="ko" label="아티스트" items={[{ key: "a", name: "이퓨", onSelect }, { key: "b", name: "창하", href: "/pages/groups/x" }]} />);
  fireEvent.click(screen.getByRole("button", { name: "이퓨" }));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("link", { name: "창하" })).toHaveAttribute("href", "/pages/groups/x");
});

it("hides the visible names but keeps the accessible name when names is false (내 아티스트)", () => {
  render(<FanAvatarRail locale="ko" label="내 아티스트" names={false} items={[{ key: "a", name: "이퓨", href: "/pages/groups/a" }]} />);
  expect(screen.getByRole("list", { name: "내 아티스트" })).not.toHaveAttribute("data-names");
  expect(screen.getByRole("link", { name: "이퓨" })).toHaveAttribute("title", "이퓨");
  expect(screen.queryByText("이퓨")).toBeNull();
});

it("marks a page-name item as source text so the Korean group name is not counted as an untranslated label", () => {
  render(<FanAvatarRail locale="en" label="My artists" names={false} items={[{ key: "add", name: "Find groups", href: "#directory-explore" }, { key: "a", name: "모임 이름", href: "/pages/groups/a", sourceText: true }]} />);
  expect(screen.getByRole("link", { name: "모임 이름" })).toHaveAttribute("data-source-text");
  expect(screen.getByRole("link", { name: "Find groups" })).not.toHaveAttribute("data-source-text");
});

it("keeps same-screen links on the page and draws loading placeholders after the items", () => {
  const { container } = render(<FanAvatarRail locale="ko" label="내 아티스트" names={false} loading={3} loadingRow="artist-loading" items={[{ key: "add", name: "모임 찾기", href: "#directory-explore", dashed: true }]} />);
  expect(screen.getByRole("link", { name: "모임 찾기" })).toHaveAttribute("href", "#directory-explore");
  expect(container.querySelectorAll('[data-row="artist-loading"]')).toHaveLength(3);
});
