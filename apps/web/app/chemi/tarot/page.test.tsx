import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: () => null, FanContentContainer: () => null }));
import TarotPage from "./page";

/** 최애 고르기 창은 뒤에 깔리는 입구 화면과 같은 Fragment 로 온다. 창의 props 를 꺼낸다. */
const propsOf = (node: { type: unknown; props: Record<string, unknown> }) =>
  node.type === Symbol.for("react.fragment")
    ? (node.props.children as { props: Record<string, unknown> }[])[1].props
    : node.props;

const original = process.env.CHEMI_TAB;
beforeEach(() => { delete process.env.CHEMI_TAB; });
afterEach(() => { if (original === undefined) delete process.env.CHEMI_TAB; else process.env.CHEMI_TAB = original; });

it("answers 404 unless CHEMI_TAB is exactly true", async () => {
  for (const value of [undefined, "false", "1"]) {
    if (value === undefined) delete process.env.CHEMI_TAB; else process.env.CHEMI_TAB = value;
    await expect(TarotPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
  }
});

it("opens the entry scene with a known favorite and step, and asks for an explicit choice otherwise", async () => {
  process.env.CHEMI_TAB = "true";
  const open = async (params: Record<string, string>) => {
    const page = await TarotPage({ searchParams: Promise.resolve(params) });
    return propsOf(page.props.children.props.children.props.children[1] as { type: unknown; props: Record<string, unknown> });
  };
  expect(await open({ c: "yuna", step: "pick" })).toMatchObject({ initialCharacter: "yuna", initialStep: "pick" });
  for (const c of ["nobody", "dosa", ""])
    expect(await open({ c, step: "enter" })).toMatchObject({ content: "tarot" });
});

it("passes the reading link only to the result step and only when it is a reading id", async () => {
  process.env.CHEMI_TAB = "true";
  const open = async (params: Record<string, string>) => {
    const page = await TarotPage({ searchParams: Promise.resolve(params) });
    return propsOf(page.props.children.props.children.props.children[1] as { type: unknown; props: Record<string, unknown> });
  };
  const id = "f712264a-858d-43ec-81b7-0bef38aabbc2";
  expect(await open({ step: "result", r: id })).toMatchObject({ initialReading: id });
  expect(await open({ step: "result", r: "x" })).toMatchObject({ content: "tarot" });
  expect(await open({ step: "enter", r: id })).toMatchObject({ content: "tarot" });
  expect(await open({ c: "dosa", step: "result", r: id })).toMatchObject({ initialReading: id, initialCharacter: "dosa" });
});

it("opens a shared card from a share id or a card number, without the drawing flow", async () => {
  process.env.CHEMI_TAB = "true";
  const open = async (params: Record<string, string>) => {
    const page = await TarotPage({ searchParams: Promise.resolve(params) });
    return propsOf(page.props.children.props.children.props.children[1] as { type: unknown; props: Record<string, unknown> });
  };
  expect(await open({ card: "12", rev: "1", c: "yuna" })).toMatchObject({ card: 12, reversed: true, character: "yuna" });
  expect(await open({ card: "x" })).toMatchObject({ card: undefined, reversed: false });
  expect(await open({ from: "abc" })).toMatchObject({ from: "abc" });
});
