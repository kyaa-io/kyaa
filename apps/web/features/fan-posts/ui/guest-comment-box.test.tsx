import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GuestCommentBox } from "./guest-comment-box";

afterEach(cleanup);

describe("GuestCommentBox", () => {
  it("shows an input-shaped box and one login button, both leading to the login", () => {
    render(<GuestCommentBox locale="ko" href="/login?returnTo=%2Fx" />);
    const links = screen.getAllByRole("link");
    expect(links.map(link => link.textContent)).toEqual(["댓글 쓰기", "로그인하고 참여하기"]);
    expect(links.every(link => link.getAttribute("href") === "/login?returnTo=%2Fx")).toBe(true);
  });
});
