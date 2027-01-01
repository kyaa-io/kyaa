import { describe, expect, it, vi } from "vitest";
import { showSourceCovers, SOURCE_COVER_NODE, SOURCE_LINK_NODE } from "../../components/notice/source-cover";
import { noticeThumbnail } from "../../features/fan-posts/domain/post-thumbnail";
import addressLines from "../__fixtures__/source-address-lines.json";
import { attachSourceCovers } from "./source-cover";

vi.mock("server-only", () => ({}));

const reel = "https://www.instagram.com/aya40099/p/DgAVk8STg50/";
const mediaId = "d8722660-c4ad-44e2-8625-580c44080075";
const stored = `/api/public/notice-media/${mediaId}`;
const line = (text: string, attrs?: Record<string, unknown>) => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content: [{ type: "text", text, marks: [{ type: "link", attrs: { href: text, target: "_blank", rel: "noopener noreferrer" } }] }] });
const caption = { type: "paragraph", content: [{ type: "text", text: "انتو بتستخدمو اي 😊" }] };
const doc = (...content: Record<string, unknown>[]) => ({ type: "doc", content });

describe("attachSourceCovers", () => {
  // The same table is read by supabase/tests/source_address_line.sql: `source_address_line` decides which 일상 posts are cards and how many
  // there are, and this reader draws the cover on the post's own page. A line one of them takes and the other does not is a post counted
  // without a cover to show, or a cover shown on a post that is not counted.
  it.each(addressLines)("reads the address of the line as PostgreSQL does: $name", async ({ node, href }) => {
    const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => ({}));
    await attachSourceCovers([doc(node)], rpc);
    expect(rpc.mock.calls.map(([, args]) => args.p_hrefs)).toEqual(href ? [[href]] : []);
  });

  it("adds the mirrored cover to the post's address line with one read for every body", async () => {
    const rpc = vi.fn(async () => ({ [reel]: `${stored}?variant=thumbnail` }));
    const other = doc(caption, line("https://news.example/a"));
    const [first, second] = await attachSourceCovers([doc(caption, line(reel)), other], rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("read_public_video_thumbnails", { p_hrefs: [reel] });
    expect(first.content[1]).toEqual(line(reel, { sourceCover: { href: reel, image: stored } }));
    expect(first.content[0]).toBe(caption);
    expect(second).toBe(other);
  });

  it("reads nothing without a social address and keeps the bodies when the read fails or has no cover", async () => {
    const rpc = vi.fn();
    const plain = doc(caption, line("https://news.example/a"));
    expect(await attachSourceCovers([plain], rpc)).toEqual([plain]);
    expect(rpc).not.toHaveBeenCalled();
    const body = doc(caption, line(reel));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await attachSourceCovers([body], async () => { throw new Error("down"); })).toEqual([body]);
    expect(await attachSourceCovers([body], async () => ({ [reel]: "https://evil.example/x.jpg" }))).toEqual([body]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(await attachSourceCovers([body], async () => ({}))).toEqual([body]);
    warn.mockRestore();
  });
});

describe("showSourceCovers and the list thumbnail", () => {
  const carded = doc(caption, line(reel, { sourceCover: { href: reel, image: stored } }));

  it("opens a post without its own picture with the cover and turns the address line into the source card", () => {
    expect(showSourceCovers(carded).content).toEqual([
      { type: SOURCE_COVER_NODE, attrs: { href: reel, image: stored } },
      caption,
      { type: SOURCE_LINK_NODE, attrs: { href: reel } },
    ]);
    expect(noticeThumbnail(carded)).toBe(`${stored}?variant=thumbnail#video`);
  });

  it("keeps a post's own photos first and ignores a cover that does not match its line", () => {
    const photo = { type: "image", attrs: { src: "/api/public/notice-media/00000000-0000-4000-8000-000000000001", width: 1080, height: 1350, alt: "x" } };
    const withPhoto = doc(caption, photo, line(reel, { sourceCover: { href: reel, image: stored } }));
    expect(showSourceCovers(withPhoto).content).toEqual([caption, photo, { type: SOURCE_LINK_NODE, attrs: { href: reel } }]);
    expect(noticeThumbnail(withPhoto)).toBe("/api/public/notice-media/00000000-0000-4000-8000-000000000001?variant=thumbnail");
    const mismatched = doc(caption, line(reel, { sourceCover: { href: "https://www.instagram.com/aya40099/p/Other/", image: stored } }));
    expect(showSourceCovers(mismatched)).toBe(mismatched);
    expect(noticeThumbnail(mismatched)).toBeNull();
    const article = doc(line("https://news.example/a", { sourceCover: { href: "https://news.example/a", image: stored } }));
    expect(showSourceCovers(article)).toBe(article);
  });
});
