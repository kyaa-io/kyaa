import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { pageRankingSchema } from "@/features/rankings/domain/types";
import { createRankingsHandlers } from "./routes";

// Recorded answer of public.read_page_fan_rank (supabase/migrations/20270116152000) from a local database: nine fans of one creator and the viewer ranked 6th.
const sql = JSON.parse(readFileSync(resolve(__dirname, "fan-rank-sql-response.json"), "utf8")) as { rows: { subjectId: string }[]; me: { subjectId: string } };
const viewer = sql.me.subjectId;
const creator = "22222222-2222-4222-8222-222222222222";

function handlers() {
  const rpc = vi.fn(async () => sql);
  return { rpc, page: createRankingsHandlers({ profileRefSecret: randomBytes(32).toString("base64"), rpc, authorize: async () => ({ appUserId: viewer }), resolveCreatorId: async () => creator }).page };
}

describe("덕질 week board: the real SQL answer through the route", () => {
  it("passes the page schema, marks my row and keeps every member id out of the body", async () => {
    const { page, rpc } = handlers();
    const res = await page(new Request("http://x/api/pages/star/rankings?metric=dukjil&period=week", { headers: { authorization: "Bearer t" } }), "star");
    const body = await res.json();
    expect(rpc).toHaveBeenCalledWith("read_page_fan_rank", { p_celebrity: creator, p_viewer: viewer });
    expect(pageRankingSchema.safeParse(body).success).toBe(true);
    expect(body.rows.filter((row: { isMe: boolean }) => row.isMe)).toHaveLength(1);
    expect(body.me).toMatchObject({ rank: 6, inTop: true, above: { nickname: "하늘", gap: 2 } });
    expect(Object.keys(body.me.ranks).sort()).toEqual(["attendance", "community", "participation", "proof"]);
    for (const { subjectId } of sql.rows) expect(JSON.stringify(body)).not.toContain(subjectId);
    expect(JSON.stringify(body)).not.toContain("achievedAt");
    // 2주 연속 TOP 3 on the first row, last month's best on the third.
    expect(body.rows[0].badge).toEqual({ lastWeekRank: 1, weekStreak: 2, monthBest: false });
    expect(body.rows[2].badge.monthBest).toBe(true);
    expect(body.total).toBe(9);
  });

  it("answers a signed-out reader without my place", async () => {
    const { page } = handlers();
    const body = await (await page(new Request("http://x/api/pages/star/rankings?metric=dukjil&period=week"), "star")).json();
    expect(body.rows.every((row: { isMe: boolean }) => row.isMe === false)).toBe(true);
  });
});
