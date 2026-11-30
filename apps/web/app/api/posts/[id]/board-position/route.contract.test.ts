import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const { rpc, authorize } = vi.hoisted(() => ({ rpc: vi.fn(), authorize: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => ({ rpc, authorize }) }));
vi.mock("@/server/wave/access", () => ({ withWaveAccess: (handler: unknown) => handler }));

const id = "11210000-0000-4000-8000-000000000012";
const call = (url = `https://kyaa.test/api/posts/${id}/board-position?locale=ko`) => GET(new Request(url), { params: Promise.resolve({ id }) });
beforeEach(() => { rpc.mockReset(); authorize.mockReset(); });

describe("GET /api/posts/{id}/board-position", () => {
  it("answers the read_post_board_position result as it is, never cached", async () => {
    // The value read_post_board_position answered on a local database for the 13th row of the fan board.
    rpc.mockResolvedValue({ before: 12 });
    const response = await call();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ before: 12 });
    expect(rpc).toHaveBeenCalledWith("read_post_board_position", { p_app_user_id: null, p_post_id: id, p_locale: "ko" });
  });
  it("answers 404 for a post this viewer cannot see on the board, and 503 for anything that is not a count", async () => {
    rpc.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
    rpc.mockResolvedValue({ before: 12, title: "leak" });
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("leak");
  });
});
