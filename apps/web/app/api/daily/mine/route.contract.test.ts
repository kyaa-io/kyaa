import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";

vi.mock("server-only", () => ({}));
const rpc = vi.hoisted(() => vi.fn());
const authorize = vi.hoisted(() => vi.fn());
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => ({ rpc, authorize }) }));
import { GET } from "./route";

const account = "11111111-1111-4111-8111-111111111111", noticeId = "33333333-3333-4333-8333-333333333333";
beforeEach(() => { vi.stubEnv("KYAA_DAILY_TAB", "true"); vi.stubEnv("KYAA_DAILY_CREATOR_INPUT", "true"); authorize.mockResolvedValue({ appUserId: account }); });
afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); authorize.mockReset(); });

const get = () => GET(new Request("http://localhost/api/daily/mine?locale=ko"));

describe("GET /api/daily/mine", () => {
  it("does not exist while the switch is off", async () => {
    vi.stubEnv("KYAA_DAILY_CREATOR_INPUT", "false");
    expect((await get()).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("refuses a visitor before reading anything", async () => {
    authorize.mockRejectedValue(new AuthError("AUTHENTICATION_REQUIRED", 401, "sign in"));
    expect((await get()).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("answers an account that is not a creator with nothing but that", async () => {
    rpc.mockResolvedValue({ creator: null });
    expect(await (await get()).json()).toEqual({ creator: null });
    expect(rpc).toHaveBeenCalledWith("read_my_daily_posts", { p_app_user_id: account, p_locale: "ko" });
  });
  it("sends the post text, not the stored document", async () => {
    const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "첫 줄" }] }] };
    rpc.mockResolvedValue({ creator: { slug: "elina", name: "Elina", image: "/elina.webp" }, counts: { pending: 0, empty: 1, done: 0 },
      posts: [{ id: noticeId, slug: "post", celebritySlug: "elina", publishedAt: "2027-01-01T00:00:00+00:00", title: "제목", body, state: "empty", picture: null, items: [] }] });
    const data = await (await get()).json();
    expect(data.posts[0]).toMatchObject({ text: "첫 줄", state: "empty" });
    expect(data.posts[0]).not.toHaveProperty("body");
  });
  it("answers a creator with no posts", async () => {
    rpc.mockResolvedValue({ creator: { slug: "elina", name: "Elina", image: "/elina.webp" }, counts: { pending: 0, empty: 0, done: 0 }, posts: [] });
    expect((await get()).status).toBe(200);
  });
});
