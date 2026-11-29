import "server-only";
import type { JSONContent } from "@tiptap/core";
import sharp from "sharp";
import { bareLinkLine, linkCardSchema, type LinkCard } from "../../components/notice/link-card";
import { pageMeta, productMetadata } from "../group-collection-import/metadata";
import { ImportError, safeRemote } from "../group-collection-import/safe-fetch";
import { MAX_PUBLIC_IMAGE_BYTES, MAX_PUBLIC_IMAGE_PIXELS } from "../media/public-image-processing";

const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8_000;
/** Saving waits for these reads, so one notice reads at most this many different addresses. */
export const MAX_LINK_CARDS = 3;

export type LinkCardDependencies = {
  /** Every request goes through the pinned, public-address-only fetch (redirects are checked hop by hop). */
  fetch?: typeof safeRemote;
  /** Keeps a copy on our own public image storage; readers never load the source site's picture. */
  registerImage(bytes: Uint8Array): Promise<{ url: string }>;
};

function decodeHtml(bytes: Buffer, contentType: string) {
  const declared = /charset=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=\s*["']?([\w-]+)/i.exec(bytes.subarray(0, 4096).toString("latin1"))?.[1];
  try { return new TextDecoder(declared ?? "utf-8").decode(bytes); } catch { return bytes.toString("utf8"); }
}

/** One read of an article page and its picture. Null when either cannot be read: the notice then keeps the address line. */
export async function readLinkCard(href: string, deps: LinkCardDependencies): Promise<LinkCard | null> {
  const fetch = deps.fetch ?? safeRemote;
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const page = await fetch(href, MAX_PAGE_BYTES, { signal });
    const contentType = page.headers["content-type"] ?? "";
    if (!/^text\/html\b/i.test(contentType)) throw new ImportError("INVALID_CONTENT");
    const html = decodeHtml(page.bytes, contentType);
    const { title, imageUrl } = productMetadata(html, page.url);
    const siteName = (pageMeta(html)["og:site_name"]?.trim() || page.url.hostname.replace(/^www\./, "")).slice(0, 80);
    const picture = await fetch(imageUrl, MAX_PUBLIC_IMAGE_BYTES, { signal });
    const source = sharp(picture.bytes, { failOn: "error", limitInputPixels: MAX_PUBLIC_IMAGE_PIXELS });
    const { width = 0, height = 0 } = await source.metadata();
    // A favicon or tracking pixel is not a thumbnail.
    if (width < 200 || height < 100) throw new ImportError("INVALID_CONTENT");
    // The card frame is 1200:630, the size article pictures are made for.
    const thumbnail = await source.rotate().resize({ width: 960, height: 504, fit: "cover" }).webp({ quality: 85 }).toBuffer();
    const stored = await deps.registerImage(new Uint8Array(thumbnail));
    return linkCardSchema.parse({ href, title: title.replace(/\s+/g, " ").trim(), siteName, image: stored.url });
  } catch (error) {
    console.warn("NOTICE_LINK_CARD_UNAVAILABLE", error instanceof ImportError ? error.code : "FAILED");
    return null;
  }
}

/** The preview is the server's alone: whatever the editor sent is dropped before the fresh read is attached. */
function withoutCard(node: JSONContent): JSONContent {
  const { linkCard: _sent, ...attrs } = node.attrs ?? {};
  return { ...node, ...(node.attrs ? { attrs } : {}), ...(Array.isArray(node.content) ? { content: node.content.map(withoutCard) } : {}) };
}

/** Adds a card to each top-level address line of the given documents. One read per address, shared by the languages. */
export async function attachLinkCards<T extends Record<string, unknown>>(documents: readonly T[], read: (href: string) => Promise<LinkCard | null>): Promise<T[]> {
  const reads = new Map<string, Promise<LinkCard | null>>();
  const card = (href: string) => {
    if (!reads.has(href) && reads.size < MAX_LINK_CARDS) reads.set(href, read(href));
    return reads.get(href) ?? Promise.resolve(null);
  };
  return Promise.all(documents.map(async document => {
    const clean = withoutCard(document as JSONContent);
    if (!Array.isArray(clean.content)) return clean as unknown as T;
    const content = await Promise.all(clean.content.map(async node => {
      const href = bareLinkLine(node);
      const found = href && /^https:\/\//i.test(href) ? await card(href) : null;
      return found ? { ...node, attrs: { ...node.attrs, linkCard: found } } : node;
    }));
    return { ...clean, content } as unknown as T;
  }));
}
