import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/components/fan-shell/fan-app-shell", () => ({ FanAppFrame: () => null, FanContentContainer: () => null }));
import StarPage from "./page";

const original = process.env.CHEMI_TAB;
beforeEach(() => { process.env.CHEMI_TAB = "true"; });
afterEach(() => { if (original === undefined) delete process.env.CHEMI_TAB; else process.env.CHEMI_TAB = original; });

async function open(params: Record<string, string>) {
  const page = await StarPage({ searchParams: Promise.resolve(params) });
  return (page.props.children.props.children.props.children[1] as { props: Record<string, unknown> }).props;
}

it("hands the favorite in the address to the flow so the first render already shows that person", async () => {
  expect(await open({ c: "elina" })).toMatchObject({ initialCharacter: "elina" });
  expect(await open({ c: "yuna", locale: "ko" })).toMatchObject({ initialCharacter: "yuna" });
});

it("asks for an explicit choice when the address has no known favorite", async () => {
  for (const c of ["nobody", "dosa", ""]) expect(await open({ c })).toMatchObject({ content: "star" });
});
