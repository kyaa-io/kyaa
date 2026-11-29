import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetDukjilCatalogCache } from "@/features/dukjil/ui/dukjil-provider";
import { ProofTabLabel } from "./proof-tab-label";

const catalog = vi.hoisted(() => ({ body: undefined as unknown, fail: false, calls: [] as string[] }));
vi.mock("./use-group-resource", () => ({
  useGroupRequest: () => ({
    ready: true, authenticated: false, ownerKey: "guest",
    request: async (url: string) => { catalog.calls.push(url); if (catalog.fail) throw new Error("UNAVAILABLE"); return catalog.body; },
  }),
  useGroupResource: () => ({ data: undefined, error: false, failure: undefined, loading: false, ownerKey: "guest", authenticated: false, ready: true, request: vi.fn(), retry: vi.fn() }),
}));
beforeEach(() => { resetDukjilCatalogCache(); Object.assign(catalog, { body: { version: 1, rules: { proof: { points: 100, firstPoints: 500 } }, missionBook: null }, fail: false, calls: [] }); });
afterEach(cleanup);

it("marks the proof reward with a small coin beside the label that never covers the text, and reads only the catalog (FB-1129)", async () => {
  const { container } = render(<ProofTabLabel label="덕후인증" locale="ko" />);
  expect(screen.getByText("덕후인증")).toBeInTheDocument();
  await waitFor(() => expect(container.querySelector('[data-earn-badge="mark"]')).toHaveTextContent("+100 마일리지"));
  const mark = container.querySelector('[data-earn-badge="mark"]')!;
  expect(mark).toHaveAttribute("title", "+100 마일리지");
  expect(container.querySelector('[data-earn-badge="corner"]')).toBeNull();
  const css = readFileSync("components/fan-ui/earn-corner.module.css", "utf8");
  expect(css.match(/\.mark \{[^}]*\}/)![0]).not.toContain("absolute");
  expect(catalog.calls).toEqual(["/api/dukjil/catalog?locale=ko"]);
});

it("takes the number from the policy, never from the code", async () => {
  catalog.body = { version: 2, rules: { proof: { points: 150 } }, missionBook: null };
  const { container } = render(<ProofTabLabel label="덕후인증" locale="ko" />);
  await waitFor(() => expect(container.querySelector('[data-earn-badge="mark"]')).toHaveTextContent("+150 마일리지"));
});

it.each([
  ["a failed catalog read", () => { catalog.fail = true; }],
  ["a policy without the proof rule", () => { catalog.body = { version: 1, rules: { checkin: { points: 2 } }, missionBook: null }; }],
])("shows the label alone for %s", async (_name, arrange) => {
  arrange();
  const { container } = render(<ProofTabLabel label="덕후인증" locale="ko" />);
  await waitFor(() => expect(catalog.calls).toHaveLength(1));
  expect(screen.getByText("덕후인증")).toBeInTheDocument();
  expect(container.querySelector("[data-earn-badge]")).toBeNull();
});

it.each([[999, false], [1000, true], [1500, true]])("highlights a %i mileage reward only at or above 1000", async (points, highlighted) => {
  catalog.body = { version: 2, rules: { proof: { points } }, missionBook: null };
  const { container } = render(<ProofTabLabel label="덕후인증" locale="ko" />);
  await waitFor(() => expect(container.querySelector('[data-earn-badge="mark"]')).not.toBeNull());
  const host = container.querySelector('[data-earn-badge="mark"]')?.parentElement;
  expect(host?.className.includes("highlight")).toBe(highlighted);
  // 강조는 동전의 한 번짜리 움직임뿐이다. 아이콘 뒤 채운 배경은 없다.
  expect(readFileSync("features/groups/ui/proof-tab-label.module.css", "utf8")).not.toMatch(/background(-color)?\s*:/);
});
