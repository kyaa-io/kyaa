import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({ value: "" }));
const toast = vi.hoisted(() => ({ show: vi.fn(() => "toast-1"), close: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search.value) }));
vi.mock("@/components/fan-ui/fan-toast", () => ({ showFanToast: toast.show, closeFanToast: toast.close }));

import { ChemiConnectionNotice } from "./connection-notice";

describe("ChemiConnectionNotice", () => {
  beforeEach(() => { search.value = ""; toast.show.mockClear(); toast.close.mockClear(); });
  afterEach(() => vi.restoreAllMocks());

  it("끊기면 오류 알림, 돌아오면 그 알림을 닫고 성공 알림을 띄운다", async () => {
    render(<ChemiConnectionNotice />);
    act(() => { window.dispatchEvent(new Event("offline")); });
    await waitFor(() => expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ title: "연결이 끊겼어요.", tone: "error" })));
    act(() => { window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(toast.show).toHaveBeenCalledWith({ title: "다시 연결됐어요.", tone: "success" }));
    expect(toast.close).toHaveBeenCalledWith("toast-1");
  });

  it("알림을 띄우지 않았으면 다시 연결돼도 아무것도 띄우지 않는다", async () => {
    render(<ChemiConnectionNotice />);
    act(() => { window.dispatchEvent(new Event("online")); });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(toast.show).not.toHaveBeenCalled();
  });

  it("선택한 언어 문구를 쓴다", async () => {
    search.value = "locale=en";
    render(<ChemiConnectionNotice />);
    act(() => { window.dispatchEvent(new Event("offline")); });
    await waitFor(() => expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ title: "Connection lost." })));
  });

  it("끊긴 문구를 불러오는 사이 다시 연결되면 알림을 띄우지 않는다", async () => {
    render(<ChemiConnectionNotice />);
    act(() => { window.dispatchEvent(new Event("offline")); window.dispatchEvent(new Event("online")); });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(toast.show).not.toHaveBeenCalled();
  });

  it("떠날 때 이벤트 구독을 푼다", async () => {
    const view = render(<ChemiConnectionNotice />);
    view.unmount();
    act(() => { window.dispatchEvent(new Event("offline")); });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(toast.show).not.toHaveBeenCalled();
  });
});
