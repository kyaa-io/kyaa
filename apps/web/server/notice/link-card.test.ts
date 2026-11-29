import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { safeRemote } from "../group-collection-import/safe-fetch";
import { bareLinkLine, linkCardSchema, showLinkCards } from "../../components/notice/link-card";
import { attachLinkCards, MAX_LINK_CARDS, readLinkCard } from "./link-card";

vi.mock("server-only", () => ({}));

const line = (text: string, attrs?: Record<string, unknown>, marks?: { type: string; attrs?: Record<string, unknown> }[]) => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
const doc = (...content: Record<string, unknown>[]) => ({ type: "doc", content });
const article = "https://news.example/article/1";
const html = '<meta property="og:title" content="팬덤 플랫폼, &#39;WAVE&#39; 개최"><meta property="og:image" content="/thumb.jpg"><meta property="og:site_name" content="한국경제">';

async function picture(width = 1200, height = 630) {
  return sharp({ create: { width, height, channels: 3, background: "#d11b62" } }).jpeg().toBuffer();
}
/** Stands for the network; the address checks stay in the real `safeRemote`, covered below. */
function network(page: { body: Buffer; type: string }, image: Buffer) {
  return vi.fn(async (url: string) => url.endsWith(".jpg")
    ? { status: 200, headers: { "content-type": "image/jpeg" }, bytes: image, url: new URL(url) }
    : { status: 200, headers: { "content-type": page.type }, bytes: page.body, url: new URL(url) });
}
const registerImage = async () => ({ url: "https://assets.example/cms-assets/public-image-assets/a.webp" });

describe("address lines", () => {
  it("takes only a line that is one address", () => {
    expect(bareLinkLine(line(` ${article} `))).toBe(article);
    expect(bareLinkLine(line(article, undefined, [{ type: "link", attrs: { href: article } }]))).toBe(article);
    expect(bareLinkLine(line(`기사 ${article}`))).toBeNull();
    expect(bareLinkLine(line(`${article} https://news.example/2`))).toBeNull();
    expect(bareLinkLine(line(article, undefined, [{ type: "link", attrs: { href: "https://elsewhere.example/" } }]))).toBeNull();
    expect(bareLinkLine({ type: "paragraph", content: [{ type: "text", text: article }, { type: "hardBreak" }] })).toBeNull();
    expect(bareLinkLine({ type: "heading", content: [{ type: "text", text: article }] })).toBeNull();
  });

  it("shows a card only while the stored preview still matches the written address", () => {
    const card = { href: article, title: "제목", siteName: "한국경제", image: "https://assets.example/a.webp" };
    expect(showLinkCards(doc(line(article, { linkCard: card }))).content![0]).toEqual({ type: "noticeLinkCard", attrs: card });
    for (const node of [line("https://news.example/changed", { linkCard: card }), line(article, { linkCard: { ...card, image: "//evil.example/a.png" } }), line(article, { linkCard: { ...card, href: "javascript:alert(1)" } }), line(article)]) {
      expect(showLinkCards(doc(node)).content![0]!.type).toBe("paragraph");
    }
    expect(linkCardSchema.safeParse({ ...card, image: "http://assets.example/a.webp" }).success).toBe(false);
  });
});

describe("one read at save time", () => {
  it("reads the title, source name and picture, and keeps our own copy in a fixed 1200:630 frame", async () => {
    const fetch = network({ body: Buffer.from(html), type: "text/html; charset=utf-8" }, await picture(1600, 1600));
    const stored: Uint8Array[] = [];
    const card = await readLinkCard(article, { fetch: fetch as never, registerImage: async bytes => { stored.push(bytes); return registerImage(); } });
    expect(card).toEqual({ href: article, title: "팬덤 플랫폼, 'WAVE' 개최", siteName: "한국경제", image: "https://assets.example/cms-assets/public-image-assets/a.webp" });
    expect(await sharp(stored[0]!).metadata()).toMatchObject({ width: 960, height: 504, format: "webp" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]![0]).toBe("https://news.example/thumb.jpg");
  });

  it("decodes a Korean page that is not UTF-8 and falls back to the host as the source name", async () => {
    // "한글" in EUC-KR.
    const body = Buffer.concat([Buffer.from('<meta charset="euc-kr"><meta property="og:title" content="'), Buffer.from([0xc7, 0xd1, 0xb1, 0xdb]), Buffer.from('"><meta property="og:image" content="/thumb.jpg">')]);
    const card = await readLinkCard("https://www.news.example/a", { fetch: network({ body, type: "text/html" }, await picture()) as never, registerImage });
    expect(card).toMatchObject({ title: "한글", siteName: "news.example" });
  });

  it.each([
    ["no picture", '<meta property="og:title" content="t">', "text/html", 1200],
    ["not a page", html, "application/json", 1200],
    ["a tiny picture", html, "text/html", 64],
  ])("keeps the address line for %s", async (_name, page, type, width) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await readLinkCard(article, { fetch: network({ body: Buffer.from(page), type }, await picture(width, width)) as never, registerImage })).toBeNull();
    warn.mockRestore();
  });

  it("never connects to a private address, directly or through a redirect", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const transport = vi.fn(async () => ({ status: 302, headers: { location: "https://169.254.169.254/latest/meta-data" }, bytes: Buffer.alloc(0) }));
    const guarded: typeof safeRemote = (value, max, deps) => safeRemote(value, max, { ...deps, resolve: async host => [{ address: host === "internal.example" ? "10.0.0.5" : "93.184.216.34", family: 4 }], transport });
    expect(await readLinkCard("https://internal.example/a", { fetch: guarded, registerImage })).toBeNull();
    expect(transport).not.toHaveBeenCalled();
    expect(await readLinkCard("https://redirect.example/a", { fetch: guarded, registerImage })).toBeNull();
    expect(transport).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe("attaching to the saved bodies", () => {
  const found = { href: article, title: "제목", siteName: "한국경제", image: "https://assets.example/a.webp" };

  it("reads each address once for both languages and drops whatever the editor sent", async () => {
    const read = vi.fn(async () => found);
    const forged = { ...found, image: "https://evil.example/pixel.png", title: "forged" };
    const [ko, en] = await attachLinkCards([doc(line("본문", { linkCard: forged }), line(article, { linkCard: forged })), doc(line(article))], read);
    expect(read).toHaveBeenCalledExactlyOnceWith(article);
    expect(ko).toEqual(doc({ type: "paragraph", attrs: {}, content: [{ type: "text", text: "본문" }] }, line(article, { linkCard: found })));
    expect(en).toEqual(doc(line(article, { linkCard: found })));
  });

  it("leaves the line as written when the read fails, and caps the number of addresses read", async () => {
    const read = vi.fn(async () => null);
    const lines = Array.from({ length: MAX_LINK_CARDS + 2 }, (_, index) => line(`https://news.example/${index}`));
    expect((await attachLinkCards([doc(...lines)], read))[0]).toEqual(doc(...lines));
    expect(read).toHaveBeenCalledTimes(MAX_LINK_CARDS);
  });
});
