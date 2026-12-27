import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChemiFeaturesProvider } from "@/features/chemi/domain/features";

const toast = vi.hoisted(() => ({ show: vi.fn() }));
vi.mock("@/components/fan-ui/fan-toast", () => ({ showFanToast: toast.show, closeFanToast: vi.fn() }));

import { TomorrowRemind } from "./tomorrow-remind";

const headers = async () => ({ Authorization: "Bearer session", "Content-Type": "application/json" });
type Call = { url: string; method: string; body: unknown };

function stub(handle: (call: Call) => Response) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = { url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return handle(call);
  }));
  return calls;
}

beforeEach(() => toast.show.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("신청하면 내일 알림(tomorrow)을 그 콘텐츠로 보내고 '내일 알려 드릴게요'로 바뀐다", async () => {
  const calls = stub(({ method }) => (method === "POST" ? Response.json({ sendAt: "2026-12-28T00:00:00Z" }) : Response.json({ reminded: false })));
  render(<TomorrowRemind content="tarot" headers={headers} />);
  fireEvent.click(await screen.findByRole("button", { name: "내일 알려 줘" }));
  expect(await screen.findByText("내일 알려 드릴게요")).toBeVisible();
  expect(screen.queryByRole("button", { name: "내일 알려 줘" })).toBeNull();
  expect(calls.find((call) => call.method === "POST")).toEqual({ url: "/api/chemi/reminders", method: "POST", body: { kind: "tomorrow", content: "tarot" } });
});

it("이미 신청했으면 처음부터 신청한 상태로 보이고 다시 신청하지 않는다", async () => {
  const calls = stub(() => Response.json({ reminded: true }));
  render(<TomorrowRemind content="star" headers={headers} />);
  expect(await screen.findByText("내일 알려 드릴게요")).toBeVisible();
  expect(calls).toEqual([{ url: "/api/chemi/reminders?content=star", method: "GET", body: undefined }]);
});

it("메일 인증이 안 된 계정은 인증 안내 알림을 띄우고 버튼을 그대로 둔다", async () => {
  stub(({ method }) => (method === "POST" ? Response.json({ error: { code: "CHEMI_MAIL_UNVERIFIED" } }, { status: 409 }) : Response.json({ reminded: false })));
  render(<TomorrowRemind content="saju" headers={headers} />);
  fireEvent.click(await screen.findByRole("button", { name: "내일 알려 줘" }));
  await waitFor(() => expect(toast.show).toHaveBeenCalledWith({ title: "메일 인증을 마치면 알림을 받을 수 있어요", tone: "error" }));
  expect(screen.getByRole("button", { name: "내일 알려 줘" })).toBeEnabled();
});

it("그 외 실패는 신청하지 못했다는 알림을 띄운다", async () => {
  stub(({ method }) => (method === "POST" ? Response.json({}, { status: 500 }) : Response.json({ reminded: false })));
  render(<TomorrowRemind content="saju" headers={headers} />);
  fireEvent.click(await screen.findByRole("button", { name: "내일 알려 줘" }));
  await waitFor(() => expect(toast.show).toHaveBeenCalledWith({ title: "알림을 신청하지 못했어요", tone: "error" }));
});

it("이 기능이 닫힌 환경(운영)에서는 그리지도 묻지도 않는다", () => {
  const calls = stub(() => Response.json({ reminded: false }));
  const { container } = render(<ChemiFeaturesProvider value={{ ask: false, reminders: false }}><TomorrowRemind content="star" headers={headers} /></ChemiFeaturesProvider>);
  expect(container).toBeEmptyDOMElement();
  expect(calls).toEqual([]);
});
