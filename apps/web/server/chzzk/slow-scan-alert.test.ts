import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createSlowScanAlert } from "./slow-scan-alert";

const room = { botToken: "123456789:token", chatId: "-1000000" };
const slow = { durationMs: 31_000, pages: 400, complete: true, stored: true };

describe("slow CHZZK scan alert", () => {
  it("warns above 30 seconds, at most once an hour", async () => {
    let clock = 0;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response("{}"));
    const alert = createSlowScanAlert({ fetcher, now: () => clock });

    await alert({ ...slow, durationMs: 30_000 }, room);
    expect(fetcher).not.toHaveBeenCalled();
    await alert(slow, room);
    clock = 3_599_999;
    await alert(slow, room);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0]?.[1]?.body)).toContain("소요 31초 · 400쪽");
    clock = 3_600_000;
    await alert(slow, room);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("stays quiet without a room and never fails the sync", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("network"));
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const alert = createSlowScanAlert({ fetcher });
    await alert(slow, {});
    expect(fetcher).not.toHaveBeenCalled();
    await expect(alert(slow, room)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("CHZZK_SLOW_SCAN_ALERT_FAILED", { status: null });
    error.mockRestore();
  });
});
