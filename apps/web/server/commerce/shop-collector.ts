import { shopItemSchema, type ShopItem, type ShopSource } from "@/features/commerce/domain/shop";

/**
 * Reads a fan page's official store list and hands it to `ingest_brand_shop` (FLENO-SHOP-MIRROR-1218).
 * Only public list pages are read (`/category/...`, allowed by the stores' robots.txt); never product, order, member or login pages.
 * Name and price are kept as the store shows them.
 */
export const SHOP_USER_AGENT = "kyaa-shop-mirror/1.0 (+https://kyaa.io)";
const MAX_PAGES = 20;
const PAGE_TIMEOUT_MS = 15_000;

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
const decode = (value: string) => value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) =>
  name[0] === "#" ? String.fromCodePoint(name[1]?.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)) : entities[name.toLowerCase()] ?? whole);
/** The text a browser shows: tags dropped, entities decoded, runs of white space read as one. */
const text = (html: string) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const absolute = (value: string, store: string) => {
  try { const url = new URL(decode(value), store); return url.protocol === "https:" ? url.href : null; } catch { return null; }
};

/** One Cafe24 list page (`xans-product-listnormal`): each product is an `<li id="anchorBoxId_N">`. */
export function parseCafe24List(html: string, storeUrl: string): ShopItem[] {
  const store = new URL(storeUrl);
  const starts = [...html.matchAll(/<li\b[^>]*\bid="anchorBoxId_(\d+)"/g)];
  const items: ShopItem[] = [];
  starts.forEach((start, index) => {
    const block = html.slice(start.index, starts[index + 1]?.index ?? html.length);
    const externalId = start[1]!;
    const path = /<a\b[^>]*\bhref="(\/product\/[^"/]+\/\d+)\//.exec(block)?.[1];
    if (!path) return;
    const url = new URL(`${path}/`, store).href;
    const anchor = /<strong\b[^>]*class="[^"]*\bname\b[^"]*"[^>]*>\s*<a\b[^>]*>([\s\S]*?)<\/a>/.exec(block)?.[1];
    // The skin's hidden "상품명 :" label sits inside the link; the name is what follows it.
    const label = anchor ? text(anchor.replace(/<span\b[^>]*class="title displaynone"[^>]*>(?:<span\b[^>]*>[^<]*<\/span>)?[^<]*<\/span>/g, "")) : "";
    const alt = /<img\b[^>]*\balt="([^"]*)"/.exec(block)?.[1];
    const name = label || (alt ? text(alt) : "");
    // Spec rows are "<strong class=title>판매가 :</strong> <span>765,000원</span>". A discounted price wins over the list price.
    const specs = [...block.matchAll(/<li\b[^>]*>\s*<strong\b[^>]*class="title[^"]*"[^>]*>([\s\S]*?)<\/strong>([\s\S]*?)<\/li>/g)]
      .map(row => ({ label: text(row[1]!), value: text(row[2]!) })).filter(row => row.label.includes("판매가") && row.value);
    const price = (specs.find(row => row.label.includes("할인")) ?? specs[0])?.value ?? null;
    const image = /<img\b[^>]*\bsrc="([^"]+)"/.exec(block)?.[1];
    const parsed = shopItemSchema.safeParse({
      externalId, name, price, url, imageUrl: image ? absolute(image, store.href) : null,
      soldOut: /ico_product_soldout|alt="품절"/.test(block),
    });
    if (parsed.success) items.push(parsed.data);
  });
  return items;
}

export type ShopRead = { complete: boolean; items: ShopItem[]; error: string | null };
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** Every page of one store's list, until a page shows nothing new. A failure part-way keeps nothing (the import is all or none). */
export async function readShopSource(source: ShopSource, fetcher: Fetcher, pause: (ms: number) => Promise<unknown> = ms => new Promise(resolve => setTimeout(resolve, ms))): Promise<ShopRead> {
  const items: ShopItem[] = [], seen = new Set<string>();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = new URL(source.listPath, source.storeUrl);
    if (page > 1) url.searchParams.set("page", String(page));
    let html: string;
    try {
      const response = await fetcher(url.href, { headers: { "user-agent": SHOP_USER_AGENT, accept: "text/html" }, redirect: "error", signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
      if (!response.ok) return { complete: false, items: [], error: `SOURCE_HTTP_${response.status}` };
      html = await response.text();
    } catch { return { complete: false, items: [], error: "SOURCE_UNREACHABLE" }; }
    const fresh = parseCafe24List(html, source.storeUrl).filter(item => !seen.has(item.externalId));
    if (!fresh.length) return page === 1 ? { complete: false, items: [], error: "SOURCE_EMPTY" } : { complete: true, items, error: null };
    for (const item of fresh) { seen.add(item.externalId); items.push(item); }
    await pause(2000);
  }
  return { complete: false, items, error: null };
}

export type ShopCollectorDeps = {
  sources(): Promise<ShopSource[]>;
  ingest(source: ShopSource, read: ShopRead): Promise<unknown>;
  fetcher: Fetcher;
  pause?: (ms: number) => Promise<unknown>;
};

/** One run over every registered store. A store that fails is recorded and the others still run. */
export async function collectBrandShops(deps: ShopCollectorDeps) {
  const results: { source: string; ok: boolean; count: number; error: string | null }[] = [];
  for (const source of await deps.sources()) {
    const read = await readShopSource(source, deps.fetcher, deps.pause);
    try {
      await deps.ingest(source, read);
      results.push({ source: source.id, ok: read.error === null, count: read.items.length, error: read.error });
    } catch {
      results.push({ source: source.id, ok: false, count: read.items.length, error: "INGEST_FAILED" });
    }
  }
  return { failed: results.some(result => !result.ok), results };
}
