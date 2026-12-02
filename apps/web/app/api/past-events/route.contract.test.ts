import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { readPastEvents } from "@/server/past-events/read-past-events";

vi.mock("@/server/wave/access", () => ({ withWaveAccess: (handler: unknown) => handler }));
vi.mock("@/server/past-events/read-past-events", () => ({ readPastEvents: vi.fn() }));

const body = { events: [{ key: "runmusic" as const, href: "/connect/runmusic", status: "done" as const, count: null }], others: [] };
const get = (query = "") => GET(new Request(`https://dev.kyaa.io/api/past-events${query}`));
beforeEach(() => vi.mocked(readPastEvents).mockResolvedValue(body));

it("returns the public event list in the content locale", async () => {
  const response = await get("?locale=en");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(body);
  expect(readPastEvents).toHaveBeenLastCalledWith("en", expect.any(Date));
});

it("rejects an unknown locale and reports a source outage", async () => {
  expect((await get("?locale=ja")).status).toBe(400);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(readPastEvents).mockRejectedValueOnce(new Error("database unavailable"));
  const response = await get();
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
});
