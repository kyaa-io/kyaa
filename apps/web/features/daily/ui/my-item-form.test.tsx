// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GroupRequestError } from "@/features/groups/ui/use-group-resource";
import type { MyItem } from "../domain/my-posts";
import { useItemForm, type ItemFormTarget } from "./my-item-form";

afterEach(cleanup);

type Row = MyItem;
const base: Row = { id: "d1c00101-0000-4000-8000-000000000001", category: "place", brand: null, name: "숲", priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null,
  accessNote: null, lat: null, lng: null, isAd: false, sortOrder: 0, verifiedByCreator: true, isPublic: true, updatedAt: "2027-01-01T10:00:00+09:00" };
const placeFields = ["region", "address", "hours", "brand", "linkUrl", "comment"] as const;
type Sent = { itemId?: string; updatedAt?: string; requestId: string; prior: string[]; item: Record<string, unknown> };

/** A stand-in for the routes: one row, written like `write_my_daily_item`. `lose` drops the answer of the next write after it is stored. */
function server(start: Row | null) {
  // `writer`: the request that wrote the stored version, null once anyone else has.
  const state = { row: start, writer: null as string | null, lose: false, fail: false, calls: [] as string[], bodies: [] as Sent[], hold: null as Promise<void> | null };
  let tick = 0;
  const stored = (row: Row, item: Sent["item"]): Row => {
    const next: Row = { ...row, category: item.category as Row["category"], name: String(item.name).trim(), isAd: Boolean(item.isAd),
      ...Object.fromEntries(placeFields.filter(key => key in item).map(key => [key, String(item[key] ?? "").trim() || null])) };
    // The kind the stored row had decides what is emptied; a place that stays a place keeps its brand and shop address.
    if (next.category !== "place") Object.assign(next, { region: null, address: null, hours: null });
    else Object.assign(next, row.category === "place" ? { brand: row.brand, linkUrl: row.linkUrl } : { brand: null, linkUrl: null });
    if (next.category !== row.category || next.brand !== row.brand || next.name !== row.name) next.priceBand = null;
    return next;
  };
  const touch = () => `2027-01-01T11:00:${String(++tick).padStart(2, "0")}+09:00`;
  const other = (change: Partial<Row>) => { state.row = { ...state.row!, ...change, updatedAt: touch() }; state.writer = null; };
  const request = async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (path.includes("/suggest")) { state.calls.push("SUGGEST"); return { items: [] }; }
    state.calls.push(method);
    if (method === "GET") { await state.hold; if (!state.row) throw new GroupRequestError(404, "FAN_WEB_NOT_FOUND"); return { item: state.row }; }
    const body = JSON.parse(String(init!.body)) as Sent;
    state.bodies.push(body);
    if (state.fail) { state.fail = false; throw new GroupRequestError(500, "FAILED"); }
    if (state.row && state.writer === body.requestId) return { item: state.row };
    if (state.row && body.updatedAt !== state.row.updatedAt && !body.prior.includes(state.writer ?? "")) throw new GroupRequestError(409, "FAN_WEB_CONFLICT");
    state.row = { ...stored(state.row ?? { ...base, id: body.itemId! }, body.item), updatedAt: touch() };
    state.writer = body.requestId;
    if (state.lose) { state.lose = false; throw new TypeError("Failed to fetch"); }
    return { item: state.row };
  };
  return { state, request, other };
}

function open(api: ReturnType<typeof server>, item: Row | null) {
  const onSaved = vi.fn(), target: ItemFormTarget = { noticeId: "d1c00101-0000-4000-8000-000000000009", item };
  function Form() {
    const form = useItemForm({ target, mine: { request: api.request, reload: async () => {}, data: undefined, failed: false } as never, locale: "ko", onSaved });
    return <>{form.body}<p role="alert">{form.error}</p><button type="button" data-testid="primary" disabled={form.primary.disabled} onClick={form.primary.onClick}>{form.primary.label}</button></>;
  }
  render(<Form />);
  return onSaved;
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
const press = async () => { await act(async () => { fireEvent.click(screen.getByTestId("primary")); }); };
const primary = () => screen.getByTestId("primary").textContent;
const chip = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const product: Row = { ...base, category: "food", brand: "농심", name: "너구리", linkUrl: "https://nongshim.com/neoguri" };
const kinds = ["place", "fashion", "beauty", "food"] as const, names = { place: "장소", fashion: "패션", beauty: "뷰티", food: "푸드" };
const manual = () => fireEvent.click(screen.getByRole("button", { name: "직접 입력" }));

describe("useItemForm, adding", () => {
  it("keeps what was typed after a lost answer when someone else changed the row, and offers the newest value", async () => {
    const api = server(null), onSaved = open(api, null);
    type("이름", "숲"); manual();
    api.state.lose = true;
    await press();
    expect(primary()).toBe("저장");
    api.other({ address: "남의 주소" });
    type("지역", "제주");
    await press();
    expect(primary()).toBe("최신 값 불러오기");
    await press();
    expect(value("지역")).toBe("제주");
    expect(value("주소")).toBe("남의 주소");
    expect(screen.getAllByText("최신 값")).toHaveLength(1);
    await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.row).toMatchObject({ region: "제주", address: "남의 주소" });
    expect(api.state.calls.filter(call => call !== "SUGGEST")).toEqual(["POST", "POST", "GET", "PATCH"]);
  });
  it("keeps a field typed away and back between two unanswered saves", async () => {
    const api = server(null); open(api, null);
    type("이름", "숲"); manual(); type("지역", "서울");
    api.state.fail = true; await press();
    type("지역", "제주");
    api.state.lose = true; await press();
    api.other({ address: "남의 주소" });
    type("지역", "서울");
    await press(); await press();
    expect(value("지역")).toBe("서울");
  });
  it("corrects its own row when nobody else changed it", async () => {
    const api = server(null), onSaved = open(api, null);
    type("이름", "숲"); manual();
    api.state.lose = true; await press();
    type("지역", "제주"); await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.row).toMatchObject({ name: "숲", region: "제주" });
  });
  it("searches from two letters, offers 'type it in' from one and saves only from the fields", async () => {
    const api = server(null), onSaved = open(api, null);
    vi.useFakeTimers();
    try {
      type("이름", " ");
      expect(screen.queryByRole("button", { name: "직접 입력" })).toBeNull();
      type("이름", "숲");
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(api.state.calls).toEqual([]);
      expect((screen.getByTestId("primary") as HTMLButtonElement).disabled).toBe(true);
      type("이름", "숲길");
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(api.state.calls).toEqual(["SUGGEST"]);
      type("이름", "숲");
    } finally { vi.useRealTimers(); }
    manual(); await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.row?.name).toBe("숲");
  });
});

describe("useItemForm, correcting", () => {
  it("goes to the conflict when another window saved first, and saves with the time it read again", async () => {
    const api = server(base), onSaved = open(api, base);
    api.other({ address: "남의 주소" });
    type("지역", "제주"); await press();
    expect(primary()).toBe("최신 값 불러오기");
    expect(api.state.calls).toEqual(["PATCH"]);
    const read = api.state.row!.updatedAt;
    await press(); await press();
    expect(api.state.bodies.at(-1)?.updatedAt).toBe(read);
    expect(onSaved).toHaveBeenCalledOnce();
  });
  it("takes a save whose answer was lost for its own, not for someone else's", async () => {
    const api = server(base), onSaved = open(api, base);
    type("지역", "제주"); api.state.lose = true; await press();
    await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.row).toMatchObject({ region: "제주" });
  });
  it("goes to the conflict after a lost answer when someone else changed only what the form does not show", async () => {
    const api = server(base), onSaved = open(api, base);
    type("지역", "제주"); api.state.lose = true; await press();
    // Another window changes the photo: every value of the form is still what this form sent.
    api.other({});
    await press();
    expect(primary()).toBe("최신 값 불러오기");
    expect(onSaved).not.toHaveBeenCalled();
    expect(api.state.calls).toEqual(["PATCH", "PATCH"]);
    expect(api.state.bodies[1].prior).toEqual([api.state.bodies[0].requestId]);
  });
  it("lets a field follow the newest value again once 'use this value' was pressed", async () => {
    const api = server(base), onSaved = open(api, base);
    api.other({ region: "부산" });
    type("지역", "제주"); await press(); await press();
    expect(value("지역")).toBe("제주");
    fireEvent.click(screen.getByRole("button", { name: "이 값 쓰기" }));
    expect(value("지역")).toBe("부산");
    api.other({ region: "대구" });
    await press(); await press();
    expect(value("지역")).toBe("대구");
    expect(screen.queryByText("최신 값")).toBeNull();
    await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.row).toMatchObject({ region: "대구" });
  });
  it("keeps a field put back to its first value after an unanswered save and someone else's change", async () => {
    const start = { ...base, region: "서울" }, api = server(start); open(api, start);
    type("지역", "제주"); api.state.lose = true; await press();
    api.other({ address: "남의 주소" });
    type("지역", "서울"); await press(); await press();
    expect(value("지역")).toBe("서울");
    expect(value("주소")).toBe("남의 주소");
  });
  it("takes no typing while the newest values are on their way, and keeps the edits through a second conflict", async () => {
    const api = server(base); open(api, base);
    api.other({ address: "남의 주소" });
    type("지역", "제주"); await press();
    let go = () => {};
    api.state.hold = new Promise(resolve => { go = resolve; });
    await press();
    type("지역", "부산");
    expect(value("지역")).toBe("제주");
    await act(async () => { go(); });
    await waitFor(() => expect(primary()).toBe("저장"));
    api.other({ hours: "09:00" });
    await press(); await press();
    expect(value("지역")).toBe("제주");
    expect(value("영업시간")).toBe("09:00");
  });
  it("leaves no brand or shop address on a place that an unanswered save had turned into a product", async () => {
    const api = server(base), onSaved = open(api, base);
    chip("푸드"); type("브랜드", "농심"); type("구매 주소", "https://nongshim.com/neoguri");
    api.state.lose = true; await press();
    expect(api.state.row).toMatchObject({ category: "food", brand: "농심", linkUrl: "https://nongshim.com/neoguri" });
    chip("장소"); await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.calls).toEqual(["PATCH", "PATCH"]);
    // The form read a place and saves a place: it leaves the two fields out, and the stored product is what empties them.
    expect(api.state.bodies[1].item).toMatchObject({ category: "place" });
    expect(api.state.bodies[1].item).not.toHaveProperty("brand");
    expect(api.state.bodies[1].item).not.toHaveProperty("linkUrl");
    expect(api.state.row).toMatchObject({ category: "place", brand: null, linkUrl: null });
  });
  it("keeps the brand, shop address and price an operator put on a place when the creator saves it as a place", async () => {
    const start = { ...base, brand: "운영자 브랜드", linkUrl: "https://example.com/shop", priceBand: "1만원대", region: "서울" };
    const api = server(start), onSaved = open(api, start);
    type("지역", "제주"); type("팬에게 보이는 한마디", "또 갈 곳"); await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.bodies[0].item).not.toHaveProperty("brand");
    expect(api.state.bodies[0].item).not.toHaveProperty("linkUrl");
    expect(api.state.row).toMatchObject({ category: "place", region: "제주", comment: "또 갈 곳", brand: "운영자 브랜드", linkUrl: "https://example.com/shop", priceBand: "1만원대" });
  });
  it("leaves no area, address or hours on a product that an unanswered save had turned into a place", async () => {
    const start = { ...product, category: "beauty" as const }, api = server(start), onSaved = open(api, start);
    chip("장소"); type("지역", "제주"); type("주소", "애월읍 1"); type("영업시간", "09:00");
    api.state.lose = true; await press();
    expect(api.state.row).toMatchObject({ category: "place", region: "제주", brand: null });
    chip("뷰티"); await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.bodies[1].item).toMatchObject({ category: "beauty" });
    expect(api.state.bodies[1].item).not.toHaveProperty("region");
    expect(api.state.row).toMatchObject({ category: "beauty", region: null, address: null, hours: null });
  });
  // All sixteen saves from one kind to another or to the same: the other kind's fields go out empty only between place and
  // product, and a kind that stays keeps everything the form has no field for.
  it.each(kinds.flatMap(from => kinds.map(to => [from, to] as const)))("saves %s as %s", async (from, to) => {
    const kept = { brand: "농심", linkUrl: "https://nongshim.com/neoguri", priceBand: "1만원대" };
    const start = from === "place" ? { ...base, ...kept, region: "서울", address: "성수동 1", hours: "09:00" } : { ...product, ...kept, category: from };
    const api = server(start), onSaved = open(api, start);
    if (to !== from) chip(names[to]);
    await press();
    expect(onSaved).toHaveBeenCalledOnce();
    const sent = api.state.bodies[0].item, crossed = (from === "place") !== (to === "place");
    expect(sent.category).toBe(to);
    if (crossed) expect(sent).toMatchObject(to === "place" ? { brand: "", linkUrl: "" } : { region: "", address: "", hours: "" });
    else for (const key of to === "place" ? ["brand", "linkUrl"] : ["region", "address", "hours"]) expect(sent).not.toHaveProperty(key);
    if (crossed) expect(api.state.row).toMatchObject({ brand: null, linkUrl: null, region: null, address: null, hours: null, priceBand: null });
    else if (to === "place") expect(api.state.row).toMatchObject({ ...kept, region: "서울", address: "성수동 1", hours: "09:00" });
    // Between two kinds of product the brand and the shop address stay; the price goes with the kind it was found for.
    else expect(api.state.row).toMatchObject({ brand: kept.brand, linkUrl: kept.linkUrl, priceBand: to === from ? kept.priceBand : null });
  });
  it("moves the typed values into a new item when the row is gone", async () => {
    const api = server(base), onSaved = open(api, base);
    type("지역", "제주"); api.other({}); await press();
    api.state.row = null;
    await press();
    expect(value("지역")).toBe("제주");
    await press();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(api.state.calls.at(-1)).toBe("POST");
    expect(api.state.row).toMatchObject({ name: "숲", region: "제주" });
  });
});
