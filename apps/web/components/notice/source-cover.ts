import type { JSONContent } from "@tiptap/core";
import { z } from "zod";
import { isRecordedReplayUrl } from "@/features/live/domain/live-watch-link";
import { bareLinkLine } from "./link-card";

/** The cover kyaa mirrored when it brought an Instagram or TikTok post over (`video_thumbnails`). The server adds it to the shown copy of
 * the paragraph that holds the post's address (`attrs.sourceCover`); the stored text never holds it. */
export const sourceCoverSchema = z.object({
  href: z.string().max(2048),
  image: z.string().regex(/^\/api\/public\/notice-media\/[0-9a-f-]{36}$/),
}).strict();
export type SourceCover = z.infer<typeof sourceCoverSchema>;

export type SourcePlatform = "Instagram" | "TikTok";

export function sourcePlatform(href: string): SourcePlatform | null {
  return isRecordedReplayUrl("instagram", href) ? "Instagram" : isRecordedReplayUrl("tiktok", href) ? "TikTok" : null;
}

/** The account written in the post's address (`instagram.com/<account>/p/…`, `tiktok.com/@<account>/video/…`); null when the address has none. */
export function sourceHandle(href: string): string | null {
  const { pathname } = new URL(href);
  const match = /^\/@?([A-Za-z0-9._]{1,30})\/(?:p|reel|video)\//.exec(pathname);
  return match ? `@${match[1]}` : null;
}

/** The cover of a paragraph that is the post's address line and carries a matching cover; null for any other node. */
export function paragraphSourceCover(node: JSONContent): SourceCover | null {
  const cover = sourceCoverSchema.safeParse(node.attrs?.sourceCover);
  return cover.success && sourcePlatform(cover.data.href) && bareLinkLine(node) === cover.data.href ? cover.data : null;
}

export const SOURCE_COVER_NODE = "noticeSourceCover";
export const SOURCE_LINK_NODE = "noticeSourceLink";

const MEDIA_NODES = new Set(["image", "video", "externalVideo", "noticeMedia"]);
const holdsMedia = (node: JSONContent): boolean => MEDIA_NODES.has(node.type ?? "") || Boolean(node.content?.some(holdsMedia));

/** Display-only copy: the address line becomes the source card, and a post without its own picture or video opens with the cover. */
export function showSourceCovers(document: JSONContent): JSONContent {
  if (!document.content) return document;
  let cover: SourceCover | null = null;
  const content = document.content.map(node => {
    const found = paragraphSourceCover(node);
    if (!found) return node;
    cover ??= found;
    return { type: SOURCE_LINK_NODE, attrs: { href: found.href } };
  });
  if (!cover) return document;
  const { href, image } = cover as SourceCover;
  return { ...document, content: holdsMedia(document) ? content : [{ type: SOURCE_COVER_NODE, attrs: { href, image } }, ...content] };
}
