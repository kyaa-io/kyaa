import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { safeRemote } from "../group-collection-import/safe-fetch";
import { bareLinkLine, labelledLinkLine, linkCardSchema, showLinkCards } from "../../components/notice/link-card";
import { attachLinkCards, createViewLinkCards, MAX_LINK_CARDS, readLinkCard, VIEW_RETRY_MS, VIEW_WAIT_MS } from "./link-card";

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

describe("a news notice's publisher line", () => {
  const found = { href: article, title: "기사 원제목", siteName: "news.example", image: "https://assets.example/a.webp" };
  const link = [{ type: "link", attrs: { href: article } }];
  const publisher = line("한국경제 · 원문", undefined, link);

  it("takes only a line that is one labelled link", () => {
    expect(labelledLinkLine(publisher)).toEqual({ href: article, label: "한국경제 · 원문" });
    expect(labelledLinkLine({ type: "paragraph", content: [{ type: "text", text: "한국경제", marks: [{ type: "bold" }, ...link] }, { type: "text", text: " · 원문", marks: link }] })).toEqual({ href: article, label: "한국경제 · 원문" });
    expect(labelledLinkLine({ type: "paragraph", content: [{ type: "text", text: "출처: " }, { type: "text", text: "한국경제", marks: link }] })).toBeNull();
    expect(labelledLinkLine({ type: "paragraph", content: [{ type: "text", text: "한국경제", marks: link }, { type: "text", text: "원문", marks: [{ type: "link", attrs: { href: "https://news.example/2" } }] }] })).toBeNull();
    expect(labelledLinkLine(line("한국경제", undefined, [{ type: "link", attrs: { href: "http://news.example/a" } }]))).toBeNull();
    expect(labelledLinkLine(line("한국경제"))).toBeNull();
  });

  it("gets the article card with the written label as its source line, only when the notice is news", async () => {
    const read = vi.fn(async () => found);
    const labelled = { ...found, siteName: "한국경제 · 원문" };
    expect((await attachLinkCards([doc(line("발췌"), publisher)], read))[0]).toEqual(doc(line("발췌"), publisher));
    expect(read).not.toHaveBeenCalled();
    expect((await attachLinkCards([doc(line("발췌"), publisher)], read, { labelled: true }))[0]).toEqual(doc(line("발췌"), line("한국경제 · 원문", { linkCard: labelled }, link)));
    const addCards = createViewLinkCards(read);
    expect(await addCards(doc(publisher))).toEqual(doc(publisher));
    const shown = await addCards(doc(line("발췌"), publisher), { labelled: true });
    expect(shown).toEqual(doc(line("발췌"), line("한국경제 · 원문", { linkCard: labelled }, link)));
    expect(showLinkCards(shown).content![1]).toEqual({ type: "noticeLinkCard", attrs: labelled });
    // An address line of the same notice keeps the name the page gives itself.
    expect((await addCards(doc(line(article)), { labelled: true })).content[0]).toEqual(line(article, { linkCard: found }));
  });

  it("keeps the labelled link as written when the article has no picture to read", async () => {
    const addCards = createViewLinkCards(async () => null);
    const shown = await addCards(doc(publisher), { labelled: true });
    expect(shown).toEqual(doc(publisher));
    expect(showLinkCards(shown).content![0]!.type).toBe("paragraph");
  });
});

describe("one read at save time", () => {
  it("reads the title, source name and picture, and keeps our own copy in the picture's own shape", async () => {
    const fetch = network({ body: Buffer.from(html), type: "text/html; charset=utf-8" }, await picture(1500, 1000));
    const stored: Uint8Array[] = [];
    const card = await readLinkCard(article, { fetch: fetch as never, registerImage: async bytes => { stored.push(bytes); return registerImage(); } });
    expect(card).toEqual({ href: article, title: "팬덤 플랫폼, 'WAVE' 개최", siteName: "한국경제", image: "https://assets.example/cms-assets/public-image-assets/a.webp", width: 960, height: 640 });
    expect(await sharp(stored[0]!).metadata()).toMatchObject({ width: 960, height: 640, format: "webp" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]![0]).toBe("https://news.example/thumb.jpg");
  });

  it("keeps the top of a photo taller than a square, where a portrait has its head, and never enlarges a small one", async () => {
    // Red head over a blue body, 2:3.
    const portrait = await sharp({ create: { width: 800, height: 1200, channels: 3, background: "#0000ff" } }).composite([{ input: await sharp({ create: { width: 800, height: 300, channels: 3, background: "#ff0000" } }).png().toBuffer(), top: 0, left: 0 }]).jpeg().toBuffer();
    const stored: Uint8Array[] = [];
    const read = (image: Buffer) => readLinkCard(article, { fetch: network({ body: Buffer.from(html), type: "text/html" }, image) as never, registerImage: async bytes => { stored.push(bytes); return registerImage(); } });
    expect(await read(portrait)).toMatchObject({ width: 800, height: 800 });
    const { data } = await sharp(stored[0]!).extract({ left: 400, top: 10, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(200);
    expect(data[2]).toBeLessThan(60);
    expect(await read(await picture(300, 200))).toMatchObject({ width: 300, height: 200 });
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

  it("reads an Instagram reel page that names its title only as twitter:title", async () => {
    const reel = "https://www.instagram.com/reel/DgAVk8STg50/";
    const page = '<meta name="twitter:title" content="Aya Mohammed (&#064;aya40099) &#x2022; Instagram reel"><meta property="og:site_name" content="Instagram"><meta property="og:image" content="https://scontent.cdninstagram.com/v/a.jpg"><title>Instagram</title>';
    const fetch = network({ body: Buffer.from(page), type: "text/html; charset=\"utf-8\"" }, await picture(640, 640));
    expect(await readLinkCard(reel, { fetch: fetch as never, registerImage })).toEqual({ href: reel, title: "Aya Mohammed (@aya40099) • Instagram reel", siteName: "Instagram", image: "https://assets.example/cms-assets/public-image-assets/a.webp", width: 640, height: 640 });
  });

  it("reads a TikTok video page, and keeps the address line when a short link ends on the site's front page", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const page = '<meta property="og:site_name" content="TikTok"/><meta property="og:image" content="https://p19.tiktokcdn.com/cover.jpg"/><meta property="og:title" content="TikTok · Scout, Suki &amp; Stella"/>';
    const video = "https://www.tiktok.com/@scout2015/video/6718335390845095173";
    expect(await readLinkCard(video, { fetch: network({ body: Buffer.from(page), type: "text/html" }, await picture()) as never, registerImage })).toMatchObject({ title: "TikTok · Scout, Suki & Stella", siteName: "TikTok" });
    const home = async (url: string) => url.endsWith(".jpg")
      ? { status: 200, headers: { "content-type": "image/jpeg" }, bytes: await picture(), url: new URL(url) }
      : { status: 200, headers: { "content-type": "text/html" }, bytes: Buffer.from(page), url: new URL("https://www.tiktok.com/?_r=1") };
    expect(await readLinkCard("https://vm.tiktok.com/ZMabcdef/", { fetch: home as never, registerImage })).toBeNull();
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

describe("showing a notice saved without a card", () => {
  const found = { href: article, title: "제목", siteName: "한국경제", image: "https://assets.example/a.webp" };
  afterEach(() => { vi.useRealTimers(); });

  it("adds the card to the shown copy only and reads each address once", async () => {
    const read = vi.fn(async () => found);
    const addCards = createViewLinkCards(read);
    const stored = doc(line("본문"), line(article));
    const written = structuredClone(stored);
    const [first, second] = await Promise.all([addCards(stored), addCards(stored)]);
    expect(first).toEqual(doc(line("본문"), line(article, { linkCard: found })));
    expect(second).toEqual(first);
    expect(await addCards(stored)).toEqual(first);
    expect(stored).toEqual(written);
    expect(read).toHaveBeenCalledExactlyOnceWith(article);
  });

  it("keeps a saved card without a read, and reads again for a line whose saved card is for another address", async () => {
    const saved = { ...found, title: "저장해 둔 제목" };
    const read = vi.fn(async (href: string) => ({ ...found, href }));
    const addCards = createViewLinkCards(read);
    expect(await addCards(doc(line(article, { linkCard: saved })))).toEqual(doc(line(article, { linkCard: saved })));
    expect(read).not.toHaveBeenCalled();
    const changed = "https://news.example/article/2";
    expect((await addCards(doc(line(changed, { linkCard: saved })))).content).toEqual([line(changed, { linkCard: { ...found, href: changed } })]);
    expect(read).toHaveBeenCalledExactlyOnceWith(changed);
  });

  it("reads only https address lines, no more different addresses than a save does", async () => {
    const read = vi.fn(async () => null);
    const lines = [line("http://news.example/plain"), line("기사 https://news.example/inline"), ...Array.from({ length: MAX_LINK_CARDS + 2 }, (_, index) => line(`https://news.example/${index}`))];
    const document = doc(...lines);
    expect(await createViewLinkCards(read)(document)).toEqual(document);
    expect(read.mock.calls).toEqual(Array.from({ length: MAX_LINK_CARDS }, (_, index) => [`https://news.example/${index}`]));
  });

  it("does not hold the page for a slow read, and the next view has its card", async () => {
    vi.useFakeTimers();
    let finish!: (card: typeof found) => void;
    const read = vi.fn(() => new Promise<typeof found>(resolve => { finish = resolve; }));
    const addCards = createViewLinkCards(read);
    const early = addCards(doc(line(article)));
    await vi.advanceTimersByTimeAsync(VIEW_WAIT_MS);
    expect(await early).toEqual(doc(line(article)));
    finish(found);
    expect(await addCards(doc(line(article)))).toEqual(doc(line(article, { linkCard: found })));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["finds nothing", async () => null],
    ["throws", async () => { throw new Error("storage down"); }],
  ])("keeps the address line when the read %s, and tries again only after a while", async (_name, failing) => {
    vi.useFakeTimers();
    const read = vi.fn<(href: string) => Promise<typeof found | null>>(failing);
    const addCards = createViewLinkCards(read);
    expect(await addCards(doc(line(article)))).toEqual(doc(line(article)));
    await vi.advanceTimersByTimeAsync(VIEW_RETRY_MS - 1);
    await addCards(doc(line(article)));
    expect(read).toHaveBeenCalledTimes(1);
    read.mockResolvedValue(found);
    await vi.advanceTimersByTimeAsync(1);
    expect(await addCards(doc(line(article)))).toEqual(doc(line(article, { linkCard: found })));
    expect(read).toHaveBeenCalledTimes(2);
  });
});
