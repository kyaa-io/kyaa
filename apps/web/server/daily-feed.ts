import "server-only";
import type { JSONContent } from "@tiptap/core";
import { bareLinkLine } from "@/components/notice/link-card";
import { dailyPageSchema, dailyRowsSchema, type DailyPost } from "@/features/daily/domain/daily";
import { parseNoticeDocument } from "@/server/notice/notice-domain";

const nodeText = (node: JSONContent): string => node.type === "hardBreak" ? "\n" : node.text ?? (node.content ?? []).map(nodeText).join("");

/** The first line the post itself wrote; an address line is not text. */
function firstLine(document: JSONContent): string {
  for (const node of document.content ?? []) {
    if (bareLinkLine(node)) continue;
    const line = nodeText(node).split("\n").map(value => value.trim()).find(Boolean);
    if (line) return line;
  }
  return "";
}

/** The rows of `list_daily_posts` as feed cards, one card for every row: which posts have a picture is decided in SQL (`daily_post_picture`),
 * the same place `total` counts. */
export function dailyFeed(raw: unknown, withTotal: boolean) {
  const data = dailyRowsSchema.parse(raw);
  const posts = data.items.map(({ title, body, ...item }): DailyPost => ({ ...item, text: firstLine(parseNoticeDocument(body) as JSONContent) || title }));
  const last = data.items.at(-1);
  return dailyPageSchema.parse({ posts, creators: data.creators, ...(withTotal ? { total: data.total } : {}), nextCursor: data.hasMore && last ? Buffer.from(JSON.stringify({ at: last.publishedAt, id: last.id })).toString("base64url") : null });
}
