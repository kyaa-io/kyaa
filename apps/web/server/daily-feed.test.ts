import { describe, expect, it, vi } from "vitest";
import { dailyPageSchema } from "@/features/daily/domain/daily";
import { dailyFeed } from "@/server/daily-feed";
import emptyRows from "./__fixtures__/daily-rows-empty.json";
import rows from "./__fixtures__/daily-rows.json";

// Both fixtures are answers of list_daily_posts as PostgreSQL returned them (local seed data).
vi.mock("server-only", () => ({}));
const rpc = vi.fn(async () => []);

describe("dailyFeed", () => {
  it("turns the real SQL answer into cards that pass the route schema", async () => {
    const page = dailyPageSchema.parse(await dailyFeed(rows, rpc));
    expect(page.posts.map(post => post.slug)).toEqual(rows.items.map(item => item.slug));
    expect(page.creators.map(creator => creator.slug)).toContain("yuna");
    expect(page.posts[0]).toMatchObject({ picture: { kind: "photo", width: 720, height: 1280 }, text: "wear this dress? yes or no 👀" });
    expect(JSON.parse(Buffer.from(page.nextCursor!, "base64url").toString())).toEqual({ at: rows.items.at(-1)!.publishedAt, id: rows.items.at(-1)!.id });
  });

  it("answers an empty page with no cursor", async () => {
    expect(await dailyFeed(emptyRows, rpc)).toMatchObject({ posts: [], nextCursor: null });
  });
});
