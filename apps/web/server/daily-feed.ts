import "server-only";
import type { JSONContent } from "@tiptap/core";
import { bareLinkLine } from "@/components/notice/link-card";
import { dailyPageSchema, dailyRowsSchema, type DailyPost } from "@/features/daily/domain/daily";
import { splitLeadMedia } from "@/features/post-items/domain/lead-media";
import { parseNoticeDocument } from "@/server/notice/notice-domain";
import { attachSourceCovers } from "@/server/notice/source-cover";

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

/** The rows of `list_daily_posts` as feed cards. A post with no photo and no video cover is left out; the cursor still moves past it.
 * `total` counts by the same rule in SQL (`daily_post_has_picture`): change both together. */
export async function dailyFeed(raw: unknown, rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>) {
  const data = dailyRowsSchema.parse(raw);
  const bodies = await attachSourceCovers(data.items.map(item => parseNoticeDocument(item.body) as JSONContent), rpc);
  const posts = data.items.flatMap(({ title, body: _body, coverSize, ...item }, index): DailyPost[] => {
    const { lead } = splitLeadMedia(bodies[index]!);
    if (!lead) return [];
    const picture = lead.kind === "photo" ? { kind: lead.kind, src: lead.src, width: lead.width, height: lead.height } : { kind: lead.kind, src: lead.image, width: coverSize?.width ?? null, height: coverSize?.height ?? null };
    return [{ ...item, text: firstLine(bodies[index]!) || title, picture }];
  });
  const last = data.items.at(-1);
  return dailyPageSchema.parse({ posts, creators: data.creators, total: data.total, nextCursor: data.hasMore && last ? Buffer.from(JSON.stringify({ at: last.publishedAt, id: last.id })).toString("base64url") : null });
}
