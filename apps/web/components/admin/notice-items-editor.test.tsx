import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NoticeItemsEditor } from "./notice-items-editor";

const channel = "10000000-0000-4000-8000-000000000001", notice = "20000000-0000-4000-8000-000000000002";
const stored = (id: string, extra: Record<string, unknown>) => ({
  id, category: "fashion", brand: null, name: "재킷", priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null, accessNote: null,
  lat: null, lng: null, isAd: false, sortOrder: 0, isPublic: false, creatorConfirmed: false, creatorConfirmedNote: null, updatedAt: "2026-12-24T10:00:00+09:00", ...extra,
});
const jacket = stored("00000000-0000-4000-8000-000000000001", { name: "벨티드 재킷" });
const cafe = stored("00000000-0000-4000-8000-000000000002", { category: "place", name: "카페 엘리나", region: "성수동", address: "서울 성동구 성수이로 1", lat: 37.544, lng: 127.056, creatorConfirmed: true, isPublic: true });
const fetchMock = vi.fn();
const headOf = (row: HTMLElement) => row.querySelector("strong")!.parentElement as HTMLElement;
const sent = () => JSON.parse(fetchMock.mock.calls.find(([, init]) => init.method === "PUT")![1].body as string).items as Record<string, unknown>[];

function open(items: unknown[]) {
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => Response.json({ items: init.method === "PUT" ? items : items }));
  render(<NoticeItemsEditor celebrityName="하늘" celebrityId={channel} noticeId={notice} apiBase="/api/admin/celebrities" canEdit locale="ko" getAccessToken={async () => "token"} />);
  return screen.findByRole("button", { name: "상세 정보 저장" });
}

beforeEach(() => { vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); fetchMock.mockReset(); vi.unstubAllGlobals(); });

describe("admin post items editor", () => {
  it("keeps publication review separate and requires evidence for a creator source", async () => {
    const save = await open([cafe]);
    const source = screen.getByRole("combobox", { name: "아이템 출처" });
    expect(source).toHaveDisplayValue("KYAA AI 분석");
    fireEvent.change(source, { target: { value: "creator" } });
    expect(source).toHaveDisplayValue("하늘 확인");
    const note = screen.getByLabelText("확인 근거 (필수)");
    expect(note).toBeRequired();
    fireEvent.change(note, { target: { value: "   " } });
    fireEvent.click(save);
    expect(screen.getByRole("alert")).toHaveTextContent("근거를 적어 주세요");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.change(note, { target: { value: "시험용 확인 기록" } });
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent()[0]).toMatchObject({ sourceKind: "creator", creatorConfirmedNote: "시험용 확인 기록" });
  });

  it.each([["장소명", "다른 곳"], ["브랜드·매장", "다른 매장"], ["분류", "food"]])("resets a stored creator source when changing %s", async (field, value) => {
    const save = await open([{ ...cafe, sourceKind: "creator", creatorConfirmedNote: "시험용 확인 기록" }]);
    const source = screen.getByRole("combobox", { name: "아이템 출처" });
    expect(source).toHaveValue("creator");
    fireEvent.change(screen.getByLabelText(field), { target: { value } });
    expect(source).toHaveValue("ai");
    fireEvent.change(source, { target: { value: "creator" } });
    expect(screen.getByLabelText("확인 근거 (필수)")).toHaveValue("");
    fireEvent.click(save);
    expect(screen.getByRole("alert")).toHaveTextContent("근거를 적어 주세요");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.change(source, { target: { value: "ai" } });
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent()[0]).toMatchObject({ sourceKind: "ai", isPublic: true, creatorConfirmedNote: "" });
  });

  it("shows each row's number, kind, name and public state in its head", async () => {
    await open([jacket, cafe]);
    const rows = screen.getAllByRole("listitem");
    expect(headOf(rows[0])).toHaveTextContent("1. 입은 것 · 벨티드 재킷비공개위로");
    expect(headOf(rows[1])).toHaveTextContent("2. 간 곳 · 카페 엘리나공개위로");
  });

  it("cannot be made public until publication review is ticked, and unticking it takes it private again", async () => {
    await open([jacket]);
    const row = screen.getAllByRole("listitem")[0];
    const publicBox = within(row).getByRole("checkbox", { name: "공개" });
    expect(publicBox).toBeDisabled();
    fireEvent.click(within(row).getByRole("checkbox", { name: "공개 전 검토 완료" }));
    expect(publicBox).toBeEnabled();
    fireEvent.click(publicBox);
    expect(headOf(row)).toHaveTextContent(/재킷공개위로/);
    fireEvent.click(within(row).getByRole("checkbox", { name: "공개 전 검토 완료" }));
    expect(publicBox).not.toBeChecked();
    expect(headOf(row)).toHaveTextContent(/재킷비공개위로/);
  });

  it("asks for the photo keys on read and on save, and sends a photo back unchanged", async () => {
    const photo = { imageUrl: "https://images.example/jacket.jpg", imageSourceUrl: "https://shop.example/jacket" };
    fireEvent.click(await open([{ ...jacket, ...photo }]));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls.map(([url]) => new URL(url, "https://admin.test").searchParams.get("images"))).toEqual(["1", "1"]);
    expect(fetchMock.mock.calls.every(([url]) => new URL(url, "https://admin.test").searchParams.get("source") === "1")).toBe(true);
    expect(sent()[0]).toMatchObject(photo);
  });

  it("sends the rows in the order they were moved to", async () => {
    const save = await open([jacket, cafe]);
    fireEvent.click(within(screen.getAllByRole("listitem")[1]).getByRole("button", { name: "위로" }));
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent().map(item => item.name)).toEqual(["카페 엘리나", "벨티드 재킷"]);
    expect(sent()[0]).toMatchObject({ id: cafe.id, isPublic: true, creatorConfirmed: true });
  });

  it("clears the place fields when a place becomes another kind, so the save is not refused", async () => {
    const save = await open([cafe]);
    fireEvent.change(screen.getByRole("combobox", { name: "분류" }), { target: { value: "food" } });
    expect(screen.queryByLabelText("주소 (상호 주소 한 줄)")).toBeNull();
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent()[0]).toMatchObject({ category: "food", region: "", address: "", hours: "", accessNote: "", lat: null, lng: null });
  });

  it.each([
    ["이름을 입력해 주세요.", (row: HTMLElement) => fireEvent.change(within(row).getByLabelText("상품·메뉴 이름"), { target: { value: " " } })],
    ["주소는 https:// 로 시작해야 합니다.", (row: HTMLElement) => fireEvent.change(within(row).getByLabelText("구매처·매장 주소 (https)"), { target: { value: "http://shop.example" } })],
    ["위도와 경도는 함께, 숫자로 입력해 주세요.", (row: HTMLElement) => { fireEvent.change(within(row).getByLabelText("분류"), { target: { value: "place" } }); fireEvent.change(within(row).getByLabelText("위도"), { target: { value: "abc" } }); }],
  ])("names the row and the problem before sending: %s", async (text, change) => {
    const save = await open([jacket]);
    change(screen.getAllByRole("listitem")[0]);
    fireEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent(`1번째 항목: ${text}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
