import { describe, expect, it, vi } from "vitest";
import { NotificationDeliveryError } from "../src/notification-domain.js";
import { parseNotificationEnv } from "../src/notification-env.js";
import { runWebPushDigestOnce, webPushDigestMessage, type WebPushDigest } from "../src/web-push-digest.js";

const base: WebPushDigest = {
  digestId: "11111111-1111-4111-8111-111111111111",
  appUserId: "22222222-2222-4222-8222-222222222222",
  locale: "ko",
  raffleResult: false,
  postCount: 1,
  creatorName: "소라",
  postTitle: "오늘 공연 후기",
  postSnippet: "와주셔서 고마워요. 다음에 또 만나요",
  advertising: false,
  subscriptions: [{ endpoint: "https://fcm.googleapis.com/fcm/send/a", p256dh: "p".repeat(30), authSecret: "s".repeat(12) }],
};
const env = (mode: string | undefined) => parseNotificationEnv({
  NOTIFICATION_WORKER_ID: "digest-test", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "s".repeat(48),
  WEB_PUSH_VAPID_SUBJECT: "mailto:ops@byus.kr", WEB_PUSH_VAPID_PUBLIC_KEY: "A".repeat(88), WEB_PUSH_VAPID_PRIVATE_KEY: "B".repeat(43),
  ...(mode ? { WEB_PUSH_DIGEST_MODE: mode } : {}),
});

describe("web push digest wording", () => {
  it("keeps the creator's title and opening words untouched", () => {
    const message = webPushDigestMessage(base);
    expect(message.title).toBe("소라");
    expect(message.body).toBe("오늘 공연 후기\n와주셔서 고마워요. 다음에 또 만나요");
  });
  it("does not repeat the title when the body starts with it", () => {
    expect(webPushDigestMessage({ ...base, postSnippet: "오늘 공연 후기 — 정말 고마워요" }).body).toBe("오늘 공연 후기 — 정말 고마워요");
  });
  it("bundles several posts into one line and the raffle result without the posts' text", () => {
    expect(webPushDigestMessage({ ...base, postCount: 3 }).body).toBe("새 글 3개 · 오늘 공연 후기");
    expect(webPushDigestMessage({ ...base, raffleResult: true, postCount: 2 })).toMatchObject({ title: "응모 결과가 나왔어요", body: "최애 새 글 2개도 있어요." });
    expect(webPushDigestMessage({ ...base, raffleResult: true, postCount: 0, locale: "en" })).toMatchObject({ title: "Your raffle result is in" });
  });
  it("marks advertising and caps long text", () => {
    expect(webPushDigestMessage({ ...base, advertising: true }).title).toBe("(광고) 소라");
    expect(webPushDigestMessage({ ...base, postTitle: "가".repeat(400), postSnippet: null }).body.length).toBe(140);
  });
});

describe("runWebPushDigestOnce", () => {
  it("does nothing and never asks the database while the mode is disabled", async () => {
    const rpc = vi.fn();
    expect(await runWebPushDigestOnce(env(undefined), { sendDigest: vi.fn() }, { rpc } as never)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("sends each claimed digest and reports it delivered", async () => {
    const rpc = vi.fn(async (name: string) => (name === "claim_web_push_digests" ? { data: [base], error: null } : { data: true, error: null }));
    const sendDigest = vi.fn(async () => {});
    expect(await runWebPushDigestOnce(env("enabled"), { sendDigest }, { rpc } as never, () => "2026-11-30T03:00:00.000Z")).toBe(1);
    expect(rpc).toHaveBeenCalledWith("claim_web_push_digests", expect.objectContaining({ p_now: "2026-11-30T03:00:00.000Z" }));
    expect(sendDigest).toHaveBeenCalledWith(base.subscriptions[0], expect.objectContaining({ digestId: base.digestId, title: "소라" }));
    expect(rpc).toHaveBeenCalledWith("finish_web_push_digest", expect.objectContaining({ p_digest_id: base.digestId, p_delivered: true, p_error: null }));
  });
  it("switches off a gone subscription and hands the day back when nothing was delivered", async () => {
    const rpc = vi.fn(async (name: string) => (name === "claim_web_push_digests" ? { data: [base], error: null } : { data: true, error: null }));
    const sendDigest = vi.fn(async () => { throw new NotificationDeliveryError("PUSH_SUBSCRIPTION_GONE", false, true); });
    expect(await runWebPushDigestOnce(env("enabled"), { sendDigest }, { rpc } as never)).toBe(0);
    expect(rpc).toHaveBeenCalledWith("fan_web_disable_push_subscription", expect.objectContaining({ p_app_user_id: base.appUserId }));
    expect(rpc).toHaveBeenCalledWith("finish_web_push_digest", expect.objectContaining({ p_delivered: false, p_error: "PUSH_SUBSCRIPTION_GONE" }));
  });
  it("counts the day as used when at least one of several devices got it", async () => {
    const two = { ...base, subscriptions: [...base.subscriptions, { endpoint: "https://fcm.googleapis.com/fcm/send/b", p256dh: "p".repeat(30), authSecret: "s".repeat(12) }] };
    const rpc = vi.fn(async (name: string) => (name === "claim_web_push_digests" ? { data: [two], error: null } : { data: true, error: null }));
    const sendDigest = vi.fn().mockRejectedValueOnce(new NotificationDeliveryError("PUSH_RATE_LIMITED", true)).mockResolvedValueOnce(undefined);
    expect(await runWebPushDigestOnce(env("enabled"), { sendDigest }, { rpc } as never)).toBe(1);
    expect(rpc).toHaveBeenCalledWith("finish_web_push_digest", expect.objectContaining({ p_delivered: true }));
  });
  it("fails closed with a fixed code when the database refuses", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "secret detail" } }));
    await expect(runWebPushDigestOnce(env("enabled"), { sendDigest: vi.fn() }, { rpc } as never)).rejects.toThrow("WEB_PUSH_DIGEST_UNAVAILABLE");
  });
});
