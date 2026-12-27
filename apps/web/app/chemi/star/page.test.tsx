import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: () => null, FanContentContainer: () => null }));
import StarPage from "./page";

/** 최애 고르기 창은 뒤에 깔리는 입구 화면과 같은 Fragment 로 온다. 창의 props 를 꺼낸다. */
const propsOf = (node: { type: unknown; props: Record<string, unknown> }) =>
  node.type === Symbol.for("react.fragment")
    ? (node.props.children as { props: Record<string, unknown> }[])[1].props
    : node.props;

const original = process.env.CHEMI_TAB;
beforeEach(() => { process.env.CHEMI_TAB = "true"; });
afterEach(() => { if (original === undefined) delete process.env.CHEMI_TAB; else process.env.CHEMI_TAB = original; });

async function open(params: Record<string, string>) {
  const page = await StarPage({ searchParams: Promise.resolve(params) });
  return propsOf(page.props.children.props.children.props.children[1] as { type: unknown; props: Record<string, unknown> });
}

it("hands the favorite in the address to the flow so the first render already shows that person", async () => {
  expect(await open({ c: "elina" })).toMatchObject({ initialCharacter: "elina" });
  expect(await open({ c: "yuna", locale: "ko" })).toMatchObject({ initialCharacter: "yuna" });
});

it("asks for an explicit choice when the address has no known favorite", async () => {
  for (const c of ["nobody", "dosa", ""]) expect(await open({ c })).toMatchObject({ content: "star" });
});
