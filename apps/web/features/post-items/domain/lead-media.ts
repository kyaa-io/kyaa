import type { JSONContent } from "@tiptap/core";
import { paragraphSourceCover, SOURCE_LINK_NODE } from "@/components/notice/source-cover";

/** The picture an official post opens with, drawn in its own media column (Figma s79RelFmx3tDgvQk2vufDu 18:726 · 18:1188):
 * the post's first photo, or — for a video post that has no photo of its own — the cover kyaa mirrored (`video_thumbnails`). */
export type LeadMedia =
  | { kind: "photo"; src: string; alt: string; width: number | null; height: number | null }
  | { kind: "cover"; href: string; image: string };

const firstImage = (node: JSONContent): JSONContent | null => node.type === "image" ? node : node.content?.reduce<JSONContent | null>((found, child) => found ?? firstImage(child), null) ?? null;

/** Removes `target` from the tree; a paragraph left empty by it goes too. */
function without(node: JSONContent, target: JSONContent): JSONContent {
  if (!node.content) return node;
  const content = node.content.filter(child => child !== target).map(child => without(child, target))
    .filter(child => !(child.type === "paragraph" && child.content && child.content.length === 0));
  return { ...node, content };
}

/** Finds the lead of `document` and returns the document without it. `source` is the stored copy as the server sent it, which still holds
 * the address line that carries the cover (the reader's copy may have moved that line to the "view original" link). With no photo and no
 * cover, `lead` is null and the document is returned as it is. */
export function splitLeadMedia(document: JSONContent, source: JSONContent = document): { lead: LeadMedia | null; rest: JSONContent } {
  const image = firstImage(document);
  if (image && typeof image.attrs?.src === "string") {
    const size = (value: unknown) => typeof value === "number" && value > 0 ? value : null;
    return { lead: { kind: "photo", src: image.attrs.src, alt: typeof image.attrs.alt === "string" ? image.attrs.alt : "", width: size(image.attrs.width), height: size(image.attrs.height) }, rest: without(document, image) };
  }
  const cover = source.content?.map(paragraphSourceCover).find(Boolean) ?? null;
  if (!cover) return { lead: null, rest: document };
  // The address line keeps its place as the source card (logo, account, "view on …"); only the cover moves to the media column.
  return { lead: { kind: "cover", href: cover.href, image: cover.image }, rest: { ...document, content: document.content?.map(node => paragraphSourceCover(node)?.href === cover.href ? { type: SOURCE_LINK_NODE, attrs: { href: cover.href } } : node) } };
}

/** The TikTok video id in a post address (`tiktok.com/@account/video/<id>`), for the in-place player; null for any other address. */
export function tiktokVideoId(href: string): string | null {
  try {
    const url = new URL(href);
    if (!/(^|\.)tiktok\.com$/.test(url.hostname)) return null;
    return /^\/@[A-Za-z0-9._]{1,30}\/video\/(\d{8,25})\/?$/.exec(url.pathname)?.[1] ?? null;
  } catch { return null; }
}

/** Whether two addresses open the same post, however each is written (`/p/<code>`, `/<account>/reel/<code>`, with or without a query). */
export function isSamePost(a: string, b: string): boolean {
  if (a === b) return true;
  const id = tiktokVideoId(a) ?? instagramEmbedSrc(a);
  return id !== null && id === (tiktokVideoId(b) ?? instagramEmbedSrc(b));
}

/** Instagram's own embed page for a post address (`instagram.com/<account>/p/<code>`, `/reel/<code>`), for the in-place player; null for any other address. */
export function instagramEmbedSrc(href: string): string | null {
  try {
    const url = new URL(href);
    if (!/(^|\.)instagram\.com$/.test(url.hostname)) return null;
    const code = /^\/(?:[A-Za-z0-9._]{1,30}\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,40})\/?$/.exec(url.pathname)?.[1];
    return code ? `https://www.instagram.com/p/${code}/embed/` : null;
  } catch { return null; }
}
