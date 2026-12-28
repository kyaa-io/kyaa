import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { splitLeadMedia, tiktokVideoId, instagramEmbedSrc, isSamePost } from "./lead-media";
import { splitSourceLine } from "./source-line";

const href = "https://www.instagram.com/changha/reel/DeAbCdEf123/";
const cover = { href, image: "/api/public/notice-media/0b4d2f6c-6d1e-4c34-9a50-2d3f5f8f9a10" };
const text = (value: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: value }] });
const addressLine = (attrs?: Record<string, unknown>): JSONContent => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content: [{ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }] });
const videoPost: JSONContent = { type: "doc", content: [text("아부다비에서의 며칠"), addressLine({ sourceCover: cover })] };

describe("the lead picture of an official post", () => {
  it("takes the mirrored cover of a video post and keeps its address line as the source card", () => {
    const { lead, rest } = splitLeadMedia(videoPost);
    expect(lead).toEqual({ kind: "cover", ...cover });
    expect(rest.content).toEqual([text("아부다비에서의 며칠"), { type: "noticeSourceLink", attrs: { href } }]);
  });
  it("finds the cover on the stored copy after the address line moved to the items' 'view original' link", () => {
    const shown = splitSourceLine(videoPost)!.rest;
    const { lead, rest } = splitLeadMedia(shown, videoPost);
    expect(lead).toEqual({ kind: "cover", ...cover });
    expect(rest.content).toEqual([text("아부다비에서의 며칠")]);
  });
  it("takes the first photo out of the text, and leaves the later photos where they are", () => {
    const first = { type: "image", attrs: { src: "/api/content-assets/20b580e3-5f23-4bf3-b6c6-b3b3eafcccfb", alt: "쿠킹 클래스", width: 3024, height: 4032 } };
    const second = { type: "image", attrs: { src: "/api/content-assets/4b18dba2-11c6-4ab3-bc8a-5f5ce5f7549b", alt: "", width: 3024, height: 4032 } };
    const { lead, rest } = splitLeadMedia({ type: "doc", content: [text("쿠킹 클래스"), first, second, addressLine({ sourceCover: cover })] });
    expect(lead).toEqual({ kind: "photo", src: first.attrs.src, alt: "쿠킹 클래스", width: 3024, height: 4032 });
    expect(rest.content?.map(node => node.type)).toEqual(["paragraph", "image", "paragraph"]);
  });
  it("leaves a post with neither photo nor cover as it is", () => {
    const post: JSONContent = { type: "doc", content: [text("글만 있는 글"), addressLine()] };
    expect(splitLeadMedia(post)).toEqual({ lead: null, rest: post });
  });
});

describe("TikTok video ids for the in-place player", () => {
  it("reads the id of a TikTok post address only", () => {
    expect(tiktokVideoId("https://www.tiktok.com/@yuna/video/7690854938997558549")).toBe("7690854938997558549");
    expect(tiktokVideoId(href)).toBeNull();
    expect(tiktokVideoId("https://www.tiktok.com.evil.example/@yuna/video/7690854938997558549")).toBeNull();
  });
});

describe("Instagram embed addresses for the in-place player", () => {
  it("reads the post code of an Instagram post or reel address only", () => {
    expect(instagramEmbedSrc("https://www.instagram.com/chang._.a/p/DhFmEHZJ1Wb")).toBe("https://www.instagram.com/p/DhFmEHZJ1Wb/embed/");
    expect(instagramEmbedSrc("https://www.instagram.com/reel/DeAbCdEf123/")).toBe("https://www.instagram.com/p/DeAbCdEf123/embed/");
    expect(instagramEmbedSrc("https://www.instagram.com/chang._.a/")).toBeNull();
    expect(instagramEmbedSrc("https://www.instagram.com.evil.example/p/DhFmEHZJ1Wb")).toBeNull();
    expect(instagramEmbedSrc("https://www.tiktok.com/@yuna/video/7690854938997558549")).toBeNull();
  });
});

describe("two addresses of one post", () => {
  it("matches them by the post they open, and keeps different posts and unknown addresses apart", () => {
    expect(isSamePost("https://www.instagram.com/chang._.a/p/DhFmEHZJ1Wb/", "https://www.instagram.com/reel/DhFmEHZJ1Wb/?utm_source=kyaa")).toBe(true);
    expect(isSamePost("https://www.tiktok.com/@yuna/video/7690854938997558549", "https://www.tiktok.com/@yuna/video/7690854938997558549/")).toBe(true);
    expect(isSamePost("https://www.instagram.com/p/DhFmEHZJ1Wb/", "https://www.instagram.com/p/DhFmEHZJ1Zz/")).toBe(false);
    expect(isSamePost("https://example.com/a", "https://example.com/b")).toBe(false);
  });
});
