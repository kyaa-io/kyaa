import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KpexTicketAlert } from "./kpex-ticket-alert";

// Sample values only; no real address.
const sample = "sample@example.com";
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("KPEX ticket alert form", () => {
  it("asks for a valid address, then for consent, before it sends anything", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<KpexTicketAlert locale="en" />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address.");
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: sample } });
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Check the box to receive KPEX emails.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the address with consent and then shows Subscribed with the address kept", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "accepted" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<KpexTicketAlert locale="ko" />);
    const button = screen.getByRole("button", { name: "알림 받기" });
    const widthClass = button.className;
    fireEvent.change(screen.getByLabelText("이메일 주소"), { target: { value: sample } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("button", { name: "신청했어요" })).toBeInTheDocument());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ locale: "ko", email: sample, consent: true });
    expect(screen.getByLabelText("이메일 주소")).toHaveValue(sample);
    expect(screen.getByRole("button", { name: "신청했어요" }).className).toContain(widthClass.split(" ")[0]!);
  });

  it("explains a rate limit and a server failure and lets the person try again", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 429 })).mockResolvedValueOnce(new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<KpexTicketAlert locale="en" />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: sample } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Too many tries"));
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not save your address"));
  });

  it("gives up on a request that never answers and lets the person try again", async () => {
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError")));
    }));
    vi.stubGlobal("fetch", fetchMock);
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    render(<KpexTicketAlert locale="en" />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: sample } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    expect(fetchMock.mock.calls[0][1].signal).toBe(timeout.signal);
    timeout.abort();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not save your address"));
    expect(screen.getByRole("button", { name: "Notify me" })).toBeEnabled();
  });
});
