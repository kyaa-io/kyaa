import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createGetWebPushPromptHandler, createPutSubscriptionHandler } from "./notification-route";
import { webPushArm } from "./web-push-arm";
import { createWebPushClickHandler } from "./web-push-click";

// Ids whose sha256 first byte is odd / even; the same values the database function web_push_arm() returned on the local database (2026-11-29).
const ASKED = "6551f449-98ec-49d2-8d36-58d9a55a5077";
const NOT_ASKED = "6a816a12-3d1b-48fd-a191-0f164e2f2f0c";
afterEach(() => vi.unstubAllEnvs());

const deps = (appUserId: string, browserSubscription: "subscribed" | "unsubscribed" = "unsubscribed") => ({
  authorize: vi.fn(async () => ({ appUserId })),
  repository: { putSubscription: vi.fn(async () => undefined), hasBrowserSubscription: vi.fn(async () => browserSubscription === "subscribed") },
});
const get = () => new Request("https://kyaa.test/api/notifications/web-push", { headers: { authorization: "Bearer t" } });
const put = (extra: Record<string, unknown>) => new Request("https://kyaa.test/api/notifications/subscriptions", {
  method: "PUT",
  headers: { authorization: "Bearer t", "content-type": "application/json" },
  body: JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p".repeat(30), auth: "a".repeat(12) }, ...extra }),
});

describe("web push arm", () => {
  it("splits members by a hash of the id, about half and half", () => {
    expect(webPushArm(ASKED)).toBe(0);
    expect(webPushArm(NOT_ASKED)).toBe(1);
    const ids = Array.from({ length: 2000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const asked = ids.filter((id) => webPushArm(id) === 0).length;
    expect(asked).toBeGreaterThan(900);
    expect(asked).toBeLessThan(1100);
  });
});

describe("GET /api/notifications/web-push", () => {
  it("asks only members in the asked half, while the feature is on, who have not turned it on", async () => {
    vi.stubEnv("KYAA_FEATURE_WEB_PUSH_PROMPT", "true");
    expect(await (await createGetWebPushPromptHandler(deps(ASKED) as never)(get())).json()).toEqual({ prompt: true });
    expect(await (await createGetWebPushPromptHandler(deps(NOT_ASKED) as never)(get())).json()).toEqual({ prompt: false });
    expect(await (await createGetWebPushPromptHandler(deps(ASKED, "subscribed") as never)(get())).json()).toEqual({ prompt: false });
  });
  it("never asks while the feature is off (production default)", async () => {
    vi.stubEnv("KYAA_FEATURE_WEB_PUSH_PROMPT", "");
    vi.stubEnv("BYUS_DATA_ENVIRONMENT", "production");
    const d = deps(ASKED);
    expect(await (await createGetWebPushPromptHandler(d as never)(get())).json()).toEqual({ prompt: false });
    expect(d.repository.hasBrowserSubscription).not.toHaveBeenCalled();
  });
  it("is on by default only in the development data environment", async () => {
    vi.stubEnv("KYAA_FEATURE_WEB_PUSH_PROMPT", "");
    vi.stubEnv("BYUS_DATA_ENVIRONMENT", "development");
    expect(await (await createGetWebPushPromptHandler(deps(ASKED) as never)(get())).json()).toEqual({ prompt: true });
  });
});

describe("PUT /api/notifications/subscriptions with consent", () => {
  it("records the time zone and where the member said yes", async () => {
    const d = deps(ASKED);
    expect((await createPutSubscriptionHandler(d as never)(put({ timeZone: "Asia/Seoul", source: "raffle" }))).status).toBe(200);
    expect(d.repository.putSubscription).toHaveBeenCalledWith(expect.objectContaining({ consent: { timeZone: "Asia/Seoul", source: "raffle" } }));
  });
  it("still saves a plain subscription without consent and refuses half a consent or an unknown source", async () => {
    const d = deps(ASKED);
    expect((await createPutSubscriptionHandler(d as never)(put({}))).status).toBe(200);
    expect(d.repository.putSubscription).toHaveBeenLastCalledWith(expect.not.objectContaining({ consent: expect.anything() }));
    expect((await createPutSubscriptionHandler(d as never)(put({ timeZone: "Asia/Seoul" }))).status).toBe(400);
    expect((await createPutSubscriptionHandler(d as never)(put({ timeZone: "Asia/Seoul", source: "ad" }))).status).toBe(400);
  });
});

describe("web push click", () => {
  const id = "33333333-3333-4333-8333-333333333333";
  const handler = (data: unknown, error: unknown = null) => {
    const rpc = vi.fn(async () => ({ data, error }));
    return { rpc, run: createWebPushClickHandler({ rpc }) };
  };
  it("records the click and redirects to the page the server stored", async () => {
    const { rpc, run } = handler("/c/sora/notices/hello");
    const response = await run(new Request("https://kyaa.test/x"), id);
    expect(rpc).toHaveBeenCalledWith("web_push_record_click", { p_digest_id: id });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/c/sora/notices/hello");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("goes home for an unknown id, a database error, or any stored value that is not a plain path", async () => {
    for (const [data, error] of [[null, null], ["/ok", { code: "x" }], ["//evil.example", null], ["https://evil.example", null]] as const) {
      const { run } = handler(data, error);
      expect((await run(new Request("https://kyaa.test/x"), id)).headers.get("location")).toBe("/");
    }
    const { rpc, run } = handler("/ok");
    expect((await run(new Request("https://kyaa.test/x"), "not-a-uuid")).headers.get("location")).toBe("/");
    expect(rpc).not.toHaveBeenCalled();
  });
});
