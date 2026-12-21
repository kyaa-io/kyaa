import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { receive, drain, after } = vi.hoisted(() => ({ receive: vi.fn(), drain: vi.fn(), after: vi.fn() }));
vi.mock("next/server", () => ({ after }));
vi.mock("../../../../server/instagram/dependencies", () => ({
  createInstagramDependencies: () => ({ config: { appSecret: "app-secret" }, commentDm: { receive, drain } }),
}));
import { GET, POST } from "./route";

const url = "http://localhost/api/instagram/webhook";
const body = JSON.stringify({ object: "instagram", entry: [] });
const signed = (secret: string) => new Request(url, { method: "POST", body, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` } });
beforeEach(() => { receive.mockReset(); drain.mockReset(); after.mockReset(); vi.stubEnv("INSTAGRAM_WEBHOOK_VERIFY_TOKEN", "verify-me"); });
afterEach(() => vi.unstubAllEnvs());

it("answers Meta's subscription check only for the configured token", async () => {
  const accepted = GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345`));
  expect(accepted.status).toBe(200);
  expect(await accepted.text()).toBe("12345");
  expect(GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=other&hub.challenge=12345`)).status).toBe(403);
});
it("rejects a delivery signed with another secret before reading it", async () => {
  expect((await POST(signed("other"))).status).toBe(401);
  expect(receive).not.toHaveBeenCalled();
});
it("stores a signed delivery, answers 200 and sends afterwards", async () => {
  const response = await POST(signed("app-secret"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  expect(receive).toHaveBeenCalledWith({ object: "instagram", entry: [] });
  expect(after).toHaveBeenCalledTimes(1);
  expect(drain).not.toHaveBeenCalled();
});
