import "server-only";
import type { JSONContent } from "@tiptap/core";
import sharp from "sharp";
import { bareLinkLine, labelledLinkLine, linkCardSchema, type LinkCard } from "../../components/notice/link-card";
import { pageMeta, productMetadata } from "../group-collection-import/metadata";
import { ImportError, safeRemote } from "../group-collection-import/safe-fetch";
import { MAX_PUBLIC_IMAGE_BYTES, MAX_PUBLIC_IMAGE_PIXELS } from "../media/public-image-processing";

const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8_000;
/** A page view waits this long for a first read. A slower read goes on and the next view has the card. */
export const VIEW_WAIT_MS = 2_500;
/** A read that failed is tried again after this long, so a short outage at the source does not keep the address line. */
export const VIEW_RETRY_MS = 10 * 60_000;
/** The tallest card picture, as height over width: a square. */
const TALLEST_FRAME = 1;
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
    // A short video link whose page the site answers with its own front page is not that video's page.
    if (page.url.pathname === "/" && new URL(href).pathname !== "/") throw new ImportError("INVALID_CONTENT");
    const meta = pageMeta(html);
    const { title, imageUrl } = productMetadata(html, page.url, meta["twitter:title"]);
    const siteName = (meta["og:site_name"]?.trim() || page.url.hostname.replace(/^www\./, "")).slice(0, 80);
    const picture = await fetch(imageUrl, MAX_PUBLIC_IMAGE_BYTES, { signal });
    const source = sharp(picture.bytes, { failOn: "error", limitInputPixels: MAX_PUBLIC_IMAGE_PIXELS });
    const { width = 0, height = 0 } = await source.metadata();
    // A favicon or tracking pixel is not a thumbnail.
    if (width < 200 || height < 100) throw new ImportError("INVALID_CONTENT");
    // The card frame takes the picture's own shape, so a landscape photo is kept whole. Only a photo taller than a square is cut,
    // from the bottom: a portrait photo keeps its head.
    const frameWidth = Math.min(width, 960), frameHeight = Math.min(Math.round(frameWidth * height / width), Math.round(frameWidth * TALLEST_FRAME));
    const thumbnail = await source.rotate().resize({ width: frameWidth, height: frameHeight, fit: "cover", position: "top" }).webp({ quality: 85 }).toBuffer();
    const stored = await deps.registerImage(new Uint8Array(thumbnail));
    return linkCardSchema.parse({ href, title: title.replace(/\s+/g, " ").trim(), siteName, image: stored.url, width: frameWidth, height: frameHeight });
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

/** `labelled`: a news notice. Its labelled link line (`한국경제 · 원문`) is the article it is about, so that line gets a card too. */
export type LinkCardLines = { labelled?: boolean };

/** The address a line's card is read from. A labelled line keeps what the operator wrote as the card's source line. */
function cardLine(node: JSONContent, lines: LinkCardLines) {
  const address = bareLinkLine(node);
  if (address) return /^https:\/\//i.test(address) ? { href: address, label: null } : null;
  return lines.labelled ? labelledLinkLine(node) : null;
}
const withLabel = (card: LinkCard, label: string | null): LinkCard => label && label.length <= 80 ? { ...card, siteName: label } : card;

/** Adds a card to each top-level address line of the given documents. One read per address, shared by the languages. */
export async function attachLinkCards<T extends Record<string, unknown>>(documents: readonly T[], read: (href: string) => Promise<LinkCard | null>, lines: LinkCardLines = {}): Promise<T[]> {
  const reads = new Map<string, Promise<LinkCard | null>>();
  const card = (href: string) => {
    if (!reads.has(href) && reads.size < MAX_LINK_CARDS) reads.set(href, read(href));
    return reads.get(href) ?? Promise.resolve(null);
  };
  return Promise.all(documents.map(async document => {
    const clean = withoutCard(document as JSONContent);
    if (!Array.isArray(clean.content)) return clean as unknown as T;
    const content = await Promise.all(clean.content.map(async node => {
      const line = cardLine(node, lines);
      const found = line ? await card(line.href) : null;
      return found ? { ...node, attrs: { ...node.attrs, linkCard: withLabel(found, line!.label) } } : node;
    }));
    return { ...clean, content } as unknown as T;
  }));
}

/** Cards for notices saved without one: added to the copy being shown, so the stored text and the publish date stay as they are.
 * Reads are kept in this process, one per address, and views that arrive during a read share it. */
export function createViewLinkCards(read: (href: string) => Promise<LinkCard | null>) {
  const reads = new Map<string, { card: Promise<LinkCard | null>; failedAt?: number }>();
  const cached = (href: string) => {
    const known = reads.get(href);
    if (known && (known.failedAt === undefined || Date.now() - known.failedAt < VIEW_RETRY_MS)) return known.card;
    const entry: { card: Promise<LinkCard | null>; failedAt?: number } = { card: read(href).catch(() => null) };
    reads.set(href, entry);
    void entry.card.then(card => { if (!card) entry.failedAt = Date.now(); });
    return entry.card;
  };
  const withinWait = async (card: Promise<LinkCard | null>) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([card, new Promise<null>(resolve => { timer = setTimeout(resolve, VIEW_WAIT_MS, null); })]); }
    finally { clearTimeout(timer); }
  };
  return async function addViewLinkCards<T extends Record<string, unknown>>(document: T, lines: LinkCardLines = {}): Promise<T> {
    const { content } = document as JSONContent;
    if (!content) return document;
    // The same addresses a save reads: the first `MAX_LINK_CARDS` different ones of the body.
    const addresses = new Set<string>();
    return { ...document, content: await Promise.all(content.map(async node => {
      const line = cardLine(node, lines);
      if (!line || !addresses.has(line.href) && addresses.size >= MAX_LINK_CARDS) return node;
      const { href } = line;
      addresses.add(href);
      const saved = linkCardSchema.safeParse(node.attrs?.linkCard);
      if (saved.success && saved.data.href === href) return node;
      const card = await withinWait(cached(href));
      return card ? { ...node, attrs: { ...node.attrs, linkCard: withLabel(card, line.label) } } : node;
    })) };
  };
}
