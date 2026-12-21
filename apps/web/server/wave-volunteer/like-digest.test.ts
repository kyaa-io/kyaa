import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWaveLikeDigestNotifier, likeDigestText } from "./like-digest";

vi.mock("server-only", () => ({}));

const digest = { hourStart: "2026-12-21T05:00:00+00:00", hourEnd: "2026-12-21T06:00:00+00:00", likes: 5, newMembers: 2, visits: 12, totalLikes: 87 };
const at = (iso: string) => () => Date.parse(iso);
function setup(claimed: unknown = digest, telegram: Response = Response.json({ ok: true })) {
  const rpc = vi.fn(async (name: string) => name === "claim_wave_like_digest" ? { data: claimed, error: null } : { data: null, error: null });
  const fetcher = vi.fn(async () => telegram);
  return { rpc, fetcher, notify: (now = at("2026-12-21T06:03:00Z")) => createWaveLikeDigestNotifier({ client: { rpc }, botToken: "123456789:token", chatId: "-1003600000001", appOrigin: "https://kyaa.io/x", fetcher: fetcher as unknown as typeof fetch, now })() };
}

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); });

describe("kyaa wave like summary", () => {
  it("writes the hour in Seoul time with counts only", () => {
    expect(likeDigestText(digest, "https://kyaa.io/kyaa-wave-fanpage?round=2")).toBe([
      "kyaa wave 2회 좋아요 · 12/21 14:00–15:00 (KST)",
      "새 좋아요 5명 (그중 이번 시간 신규 가입 2명)",
      "짧은 주소 kyaa.io/go/wave2 방문 12회",
      "누적 좋아요 87명",
      "https://kyaa.io/kyaa-wave-fanpage?round=2",
    ].join("\n"));
    expect(likeDigestText({ ...digest, hourStart: "2027-01-25T14:00:00Z", hourEnd: "2027-01-25T15:00:00Z" }, "u").split("\n")[0]).toBe("kyaa wave 2회 좋아요 · 01/25 23:00–24:00 (KST)");
  });

  it("claims the last hour for the round-2 notice and the wave2 short link, sends it to the room and marks it sent", async () => {
    const { rpc, fetcher, notify } = setup();
    expect(await notify()).toBe("sent");
    expect(rpc).toHaveBeenCalledWith("claim_wave_like_digest", { p_notice_slug: "kyaa-wave-volunteer-2", p_visit_campaign: "wave2-guide", p_now: "2026-12-21T06:03:00.000Z" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot123456789:token/sendMessage");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ chat_id: "-1003600000001", disable_web_page_preview: true });
    expect(body.parse_mode).toBeUndefined();
    expect(body.text).toContain("https://kyaa.io/kyaa-wave-fanpage?round=2");
    expect(rpc).toHaveBeenLastCalledWith("finish_wave_like_digest", { p_hour_start: digest.hourStart });
  });

  it("sends nothing for an hour the database skips (no like and no visit, or already sent)", async () => {
    const { rpc, fetcher, notify } = setup(null);
    expect(await notify()).toBe("none");
    expect(fetcher).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("leaves a failed send unfinished so a later tick can try again, and never throws", async () => {
    const refused = setup(digest, Response.json({ ok: false }, { status: 400 }));
    expect(await refused.notify()).toBe("failed");
    expect(refused.rpc).not.toHaveBeenCalledWith("finish_wave_like_digest", expect.anything());
    const broken = setup(digest);
    broken.fetcher.mockRejectedValue(new Error("network"));
    expect(await broken.notify()).toBe("failed");
    const missing = setup();
    missing.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } } as never);
    expect(await missing.notify()).toBe("failed");
  });

  it("reports the last hour of 1/25 and then stops without asking the database", async () => {
    const last = setup();
    expect(await last.notify(at("2027-01-26T00:04:00+09:00"))).toBe("sent");
    const over = setup();
    expect(await over.notify(at("2027-01-26T01:00:00+09:00"))).toBe("over");
    expect(over.rpc).not.toHaveBeenCalled();
    expect(over.fetcher).not.toHaveBeenCalled();
  });
});
