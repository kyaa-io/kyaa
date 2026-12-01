import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FanPageOperatorLink, MyOperatorLinks } from "./operator-entry-links";

const state = vi.hoisted(() => ({ summary: { status: "loading" } as { status: string; data?: unknown }, paths: [] as Array<string | null> }));
vi.mock("@/features/auth/client/cognito-auth", () => {
  const getAccessToken = async () => "token";
  return { useByUsAuth: () => ({ ready: true, authenticated: true, user: { id: "fan-1" }, getAccessToken }) };
});
vi.mock("@/components/fan-ui/use-owned-fan-resource", () => ({ useOwnedFanResource: (path: string | null) => { state.paths.push(path); return { state: state.summary }; } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const channel = { id: "11111111-1111-4111-8111-111111111111", slug: "elina", status: "published", nameKo: "엘리나", nameEn: "Elina" };
const channels = () => vi.fn(async () => Response.json({ kind: "operator", role: "operator", celebrities: [channel] }));
const links = () => <><MyOperatorLinks locale="ko" /><FanPageOperatorLink slug="elina" locale="ko" /></>;

beforeEach(() => { state.summary = { status: "loading" }; state.paths.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); });

it.each([
  ["while the summary is loading", { status: "loading" }],
  ["after the summary failed", { status: "error" }],
  ["for a fan without a grant", { status: "ready", data: { operator: false } }],
  ["when the summary could not say", { status: "ready", data: {} }],
])("sends no operator request %s", async (_label, summary) => {
  const fetchMock = channels();
  vi.stubGlobal("fetch", fetchMock);
  state.summary = summary;
  render(links());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByRole("link")).toBeNull();
});

it("asks the gate and shows the links for a fan the summary names as an operator", async () => {
  const fetchMock = channels();
  vi.stubGlobal("fetch", fetchMock);
  state.summary = { status: "ready", data: { operator: true } };
  render(links());
  await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(2));
  expect(fetchMock).toHaveBeenCalledWith("/api/operator/channels", expect.objectContaining({ method: "GET" }));
  expect(state.paths).toContain("/api/me/summary?locale=ko&tierStages=1&hearts=1&gifts=1&operator=1");
});
