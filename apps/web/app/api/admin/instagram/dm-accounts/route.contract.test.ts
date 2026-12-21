import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { authorize } = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock("../../../../../server/instagram/dependencies", () => ({
  createInstagramDependencies: () => ({
    config: { appSecret: "app-secret", origin: "http://localhost:3000" },
    provider: { authorizationUrl: (state: string, redirectUri: string) => `https://www.instagram.com/oauth/authorize?${new URLSearchParams({ state, redirect_uri: redirectUri, scope: "instagram_business_basic" })}` },
    authorize,
  }),
}));
import { POST } from "./route";

const request = () => new Request("http://localhost:3000/api/admin/instagram/dm-accounts", { method: "POST", body: JSON.stringify({ username: "sallylab_official" }) });
beforeEach(() => { authorize.mockReset(); });

it("refuses anyone below operator", async () => {
  authorize.mockResolvedValue({ role: "viewer" });
  expect((await POST(request())).status).toBe(403);
  authorize.mockRejectedValue(new Error("AUTHENTICATION_REQUIRED"));
  expect((await POST(request())).status).toBe(403);
});
it("returns a one-hour consent link with the comment and message permissions", async () => {
  authorize.mockResolvedValue({ role: "operator" });
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  const { connectionUrl, expiresIn } = await response.json();
  const link = new URL(connectionUrl);
  expect(expiresIn).toBe(3600);
  expect(link.searchParams.get("state")).toMatch(/^dm\./);
  expect(link.searchParams.get("scope")).toBe("instagram_business_basic,instagram_business_manage_comments,instagram_business_manage_messages");
});
