import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/chemi/fortune/goodday/route";

vi.mock("server-only", () => ({}));
const rpc = vi.fn();
vi.mock("@/server/fanpage/dependencies", () => ({
  createFanpageDependencies: () => ({ authorize: async () => ({ appUserId: "11111111-1111-4111-8111-111111111111" }), rpc }),
}));

const birth = { birthDate: "1995-05-05", birthTime: "14:30", calendar: "solar", gender: "female", timePrecision: "exact" };
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/chemi/fortune/goodday", {
    method: "POST",
    headers: { authorization: "Bearer test" },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  vi.stubEnv("CHEMI_TAB", "true");
  vi.useFakeTimers({ now: new Date("2026-11-21T03:00:00Z"), toFake: ["Date"] });
  rpc.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("only quotes the price before the fan confirms", async () => {
  rpc.mockResolvedValueOnce({ price: 10, balance: 25 });
  const body = await (await post({ character: "changha", purpose: "love", confirm: false })).json();
  expect(body).toMatchObject({ price: 10, balance: 25 });
  expect(rpc.mock.calls).toEqual([["chemi_point_goodday", expect.objectContaining({ p_purpose: "love", p_result: null })]]);
});

it("does not compute or charge when the balance is short", async () => {
  rpc.mockResolvedValueOnce({ price: 10, balance: 4 });
  await post({ character: "changha", purpose: "love", confirm: true });
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("returns the first result again without charging on a replay", async () => {
  rpc.mockResolvedValueOnce({ price: 0, balance: 25, readingId: "r1", result: { days: [] }, replayed: true });
  const body = await (await post({ character: "yuna", purpose: "work", confirm: true })).json();
  expect(body.replayed).toBe(true);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("saves three days from tomorrow for the chosen purpose", async () => {
  rpc.mockResolvedValueOnce({ price: 10, balance: 25 }).mockResolvedValueOnce({ birth }).mockImplementationOnce(async (_name, args) => ({ readingId: "r2", result: args.p_result }));
  const body = await (await post({ character: "elina", purpose: "money", confirm: true })).json();
  const saved = rpc.mock.calls[2]!;
  expect(saved[0]).toBe("chemi_point_goodday");
  expect(saved[1].p_result).toMatchObject({ purpose: "money", from: "2026-11-22", to: "2026-12-21" });
  expect(body.result.days).toHaveLength(3);
  const scores = body.result.days.map((d: { score: number }) => d.score);
  expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  for (const d of body.result.days) expect(d.day > "2026-11-21" && d.day <= "2026-12-21").toBe(true);
});

it("refuses purposes outside the five before reading the wallet", async () => {
  expect((await post({ character: "elina", purpose: "rest", confirm: true })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
