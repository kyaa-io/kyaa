import type { JSONContent } from "@tiptap/core";
import { bareLinkLine } from "@/components/notice/link-card";
import { sourcePlatform } from "@/components/notice/source-cover";

/** The last line of a collected post is its Instagram or TikTok address. The reader's copy can swap that line for the "view original" button
 * under the item list; the stored document is never changed. Returns the address and the document without that line, or null. */
export function splitSourceLine(document: JSONContent): { href: string; rest: JSONContent } | null {
  const blocks = document.content;
  const last = blocks?.at(-1);
  const href = last ? bareLinkLine(last) : null;
  if (!blocks || !href || !sourcePlatform(href)) return null;
  return { href, rest: { ...document, content: blocks.slice(0, -1) } };
}

export const hasPhoto = (document: JSONContent): boolean => document.type === "image" || Boolean(document.content?.some(hasPhoto));
