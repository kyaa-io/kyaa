import "server-only";
import type { JSONContent } from "@tiptap/core";
import { z } from "zod";
import { bareLinkLine } from "@/components/notice/link-card";
import { sourcePlatform } from "@/components/notice/source-cover";

const coversSchema = z.record(z.string(), z.string().regex(/^\/api\/public\/notice-media\/[0-9a-f-]{36}\?variant=thumbnail$/));
/** `read_public_video_thumbnails` reads at most this many addresses per call. */
const MAX_ADDRESSES = 100;

/** Adds the mirrored cover of each Instagram or TikTok address line to the shown copy of the given bodies (`attrs.sourceCover`).
 * One read for all bodies. A body whose post has no cover, or a read that fails, keeps the address line as it is. */
export async function attachSourceCovers<T>(bodies: readonly T[], rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>): Promise<T[]> {
  const addressLine = (node: JSONContent) => { const href = bareLinkLine(node); return href && sourcePlatform(href) ? href : null; };
  const hrefs = [...new Set(bodies.flatMap(body => (body as JSONContent).content?.map(addressLine).filter((href): href is string => Boolean(href)) ?? []))].slice(0, MAX_ADDRESSES);
  if (!hrefs.length) return [...bodies];
  let covers: z.infer<typeof coversSchema>;
  try {
    covers = coversSchema.parse(await rpc("read_public_video_thumbnails", { p_hrefs: hrefs }));
  } catch {
    console.warn("NOTICE_SOURCE_COVER_UNAVAILABLE");
    return [...bodies];
  }
  return bodies.map(body => {
    const document = body as JSONContent;
    if (!document.content?.some(node => { const href = addressLine(node); return href && covers[href]; })) return body;
    return { ...document, content: document.content.map(node => {
      const href = addressLine(node), cover = href && covers[href];
      return cover ? { ...node, attrs: { ...node.attrs, sourceCover: { href, image: cover.slice(0, cover.indexOf("?")) } } } : node;
    }) } as T;
  });
}
