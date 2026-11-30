import type { JSONContent } from "@tiptap/core";
import { z } from "zod";
import { splitLinks } from "../../features/content-safety/domain/linkify";

/** The article preview the server read: stored on the paragraph that holds the address (`attrs.linkCard`) when the notice is
 * saved, or added to the shown copy of one saved without it. A reader that does not know it still shows the address line. */
export const linkCardSchema = z.object({
  href: z.string().max(2048).regex(/^https:\/\//i),
  title: z.string().trim().min(1).max(200),
  siteName: z.string().trim().min(1).max(80),
  // An HTTPS address or one of this site's own paths; never `//host`.
  image: z.string().max(2048).regex(/^(?:https:\/\/|\/(?!\/))/i),
}).strict();
export type LinkCard = z.infer<typeof linkCardSchema>;

/** The address of a paragraph that is one web address and nothing else; null for any other line. */
export function bareLinkLine(node: JSONContent): string | null {
  if (node.type !== "paragraph" || !node.content?.length || node.content.some(child => child.type !== "text")) return null;
  const text = node.content.map(child => child.text ?? "").join("").trim();
  const parts = splitLinks(text);
  if (parts.length !== 1 || parts[0].type !== "link") return null;
  const { href } = parts[0];
  // A link that goes somewhere other than the written address is a labelled link, not an address line.
  const targets = node.content.flatMap(child => child.marks ?? []).filter(mark => mark.type === "link").map(mark => String(mark.attrs?.href ?? ""));
  return targets.every(target => target === href || target === text) ? href : null;
}

export const LINK_CARD_NODE = "noticeLinkCard";

/** Display-only copy: a top-level address line that carries a matching card becomes a card node. */
export function showLinkCards(document: JSONContent): JSONContent {
  if (!document.content) return document;
  return { ...document, content: document.content.map(node => {
    const card = linkCardSchema.safeParse(node.attrs?.linkCard);
    return card.success && bareLinkLine(node) === card.data.href ? { type: LINK_CARD_NODE, attrs: card.data } : node;
  }) };
}
