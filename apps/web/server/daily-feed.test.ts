import { describe, expect, it, vi } from "vitest";
import { dailyPageSchema } from "@/features/daily/domain/daily";
import { dailyFeed } from "@/server/daily-feed";
import emptyRows from "./__fixtures__/daily-rows-empty.json";
import rows from "./__fixtures__/daily-rows.json";

// daily-rows.json is what PostgreSQL answered in supabase/tests/daily_posts_cards.sql, where the choice of cards is tested.
vi.mock("server-only", () => ({}));

describe("dailyFeed", () => {
  it("turns the real SQL answer into cards that pass the route schema", () => {
    const page = dailyPageSchema.parse(dailyFeed(rows, true));
    expect(page.posts.map(post => post.slug)).toEqual(rows.items.map(item => item.slug));
    expect(page.posts[0]).toMatchObject({ picture: { kind: "photo", width: 720, height: 1280 }, text: "wear this dress?" });
    expect(page.posts[1]).toMatchObject({ picture: { kind: "cover", width: 720, height: 960 }, text: "new hat" });
    expect(page.total).toBe(rows.total);
    expect(JSON.parse(Buffer.from(page.nextCursor!, "base64url").toString())).toEqual({ at: rows.items.at(-1)!.publishedAt, id: rows.items.at(-1)!.id });
  });

  it("draws every row it is given, whatever the body holds", () => {
    const line = (href: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "https://www.instagram.com/p/DailyOther/", marks: [{ type: "link", attrs: { href } }] }] }] });
    const items = [line("https://example.com/shop"), line("https://www.instagram.com/p/DailyOther/")].map(body => ({ ...rows.items[1]!, body }));
    const page = dailyFeed({ ...rows, items, total: 2, hasMore: false }, true);
    expect(page.posts).toHaveLength(page.total!);
  });

  it("answers an empty page with no cursor", () => {
    expect(dailyFeed(emptyRows, true)).toMatchObject({ posts: [], total: 0, nextCursor: null });
  });
});
