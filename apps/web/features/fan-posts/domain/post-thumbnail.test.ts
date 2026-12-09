import { describe, expect, it, vi } from "vitest";
import { withPostThumbnails } from "@/server/search/post-thumbnails";
import { HomeNoticeRepository } from "@/server/home-notice/home-notice-repository";
import { fanPostThumbnail, feedItemThumbnail, groupMediaThumbnail, groupPostThumbnail, isVideoCover, noticeThumbnail, popularPostThumbnail, postMediaSchema, postMediaThumbnail } from "./post-thumbnail";
import type { FeedItem } from "./feed";

vi.mock("server-only", () => ({}));


const id = "0f3a1c52-1111-4222-8333-444455556666";
const image = (src: string) => ({ type: "image", attrs: { src, alt: "사진" } });
const doc = (...content: unknown[]) => ({ type: "doc", content });

describe("post list thumbnails", () => {
  it("uses the first photo of a public fan post, else its video cover", () => {
    expect(fanPostThumbnail({ visibility: "public", assets: [{ id: "a" }, { id: "b" }], video: { id: "v" } })).toBe("/api/content-assets/a?size=thumbnail");
    expect(fanPostThumbnail({ visibility: "public", assets: [], video: { id: "v" } })).toBe("/api/fan-posts/media/v?variant=thumbnail#video");
    expect(fanPostThumbnail({ visibility: "public", assets: [] })).toBeNull();
  });
  it("answers no address for members-only posts, because a list <img> carries no login", () => {
    expect(fanPostThumbnail({ visibility: "members", assets: [{ id: "a" }] })).toBeNull();
    expect(groupPostThumbnail({ visibility: "members", assets: [{ id: "a" }] })).toBeNull();
    expect(groupPostThumbnail({ visibility: "public", assets: [{ id: "a" }] })).toBe("/api/groups/media/a?variant=thumbnail");
  });
  it("prefers an attached photo when a video appears earlier in a group or notice", () => {
    expect(groupPostThumbnail({ visibility: "public", assets: [{ id: "v", kind: "video" }, { id: "a", kind: "image" }] })).toBe(groupMediaThumbnail("a"));
    const photo = "/images/notices/notice-winner.webp";
    expect(noticeThumbnail(doc({ type: "noticeMedia", attrs: { src: "https://youtu.be/abcdefghijk" } }, image(photo)))).toBe(photo);
  });
  it("takes the first media of a notice body in reading order", () => {
    const body = doc(
      { type: "paragraph", content: [{ type: "text", text: "글" }] },
      { type: "blockquote", content: [image("/images/notices/notice-winner.webp")] },
      image("https://cdn.example.test/second.jpg"),
    );
    expect(noticeThumbnail(body)).toBe("/images/notices/notice-winner.webp");
  });
  it("reads each media node kind and skips one a list cannot show", () => {
    expect(noticeThumbnail([{ type: "noticeMedia", attrs: { src: "https://youtu.be/abcdefghijk" } }])).toBe("https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg#video");
    expect(noticeThumbnail([{ type: "video", attrs: { src: `/api/public/notice-media/${id}`, poster: `/api/public/notice-media/${id}?variant=thumbnail` } }])).toBe(`/api/public/notice-media/${id}?variant=thumbnail#video`);
    expect(noticeThumbnail([image(`/api/public/notice-media/${id}`)])).toBe(`/api/public/notice-media/${id}?variant=thumbnail`);
    expect(noticeThumbnail([{ type: "externalVideo", attrs: { state: "unavailable", src: null } }, image("https://cdn.example.test/a.jpg")])).toBe("https://cdn.example.test/a.jpg");
    expect(noticeThumbnail([image("http://cdn.example.test/a.jpg"), image("javascript:alert(1)")])).toBeNull();
    expect(noticeThumbnail(doc({ type: "paragraph", content: [{ type: "text", text: "https://youtu.be/abcdefghijk" }] }))).toBeNull();
  });
  it("uses an attached private image only for a public notice", () => {
    const notice = (visibility: string) => ({ kind: "notice", visibility, body: doc(image(`/api/content-assets/${id}`)) }) as unknown as FeedItem;
    expect(feedItemThumbnail(notice("public"))).toBe(`/api/content-assets/${id}?size=thumbnail`);
    expect(feedItemThumbnail(notice("members"))).toBeNull();
  });
  it("maps the Hot board and search media entries", () => {
    expect(popularPostThumbnail({ source: "group", asset: { id, width: 1, height: 1 } })).toBe(`/api/groups/media/${id}?variant=thumbnail`);
    expect(popularPostThumbnail({ source: "fan", asset: null, thumbnailUrl: "/api/fan-posts/media/v?variant=thumbnail" })).toBe("/api/fan-posts/media/v?variant=thumbnail");
    expect(popularPostThumbnail({ source: "fan", asset: null })).toBeNull();
    expect(postMediaThumbnail({ video: id })).toBe(`/api/fan-posts/media/${id}?variant=thumbnail#video`);
    expect(postMediaThumbnail(undefined)).toBeNull();
  });
});

describe("video covers", () => {
  const poster = `/api/public/notice-media/${id}?variant=thumbnail`;
  it("marks every cover that stands for a video, whichever list it comes from", () => {
    const covers = [
      fanPostThumbnail({ visibility: "public", video: { id: "v" } }),
      groupPostThumbnail({ visibility: "public", assets: [{ id: "a", kind: "video" }] }),
      noticeThumbnail([{ type: "video", attrs: { poster } }]),
      noticeThumbnail([{ type: "noticeMedia", attrs: { src: "https://youtu.be/abcdefghijk" } }]),
      noticeThumbnail([{ type: "noticeMedia", attrs: { src: "https://kyaa.io/public-assets/cms-assets/a/b.mp4", poster: "/public-assets/cms-assets/a/b.webp" } }]),
      noticeThumbnail([{ type: "externalVideo", attrs: { poster: "https://cdn.example.test/p.jpg" } }]),
      noticeThumbnail([{ type: "externalVideo", attrs: { src: "https://youtu.be/abcdefghijk" } }]),
      postMediaThumbnail({ video: id }),
      postMediaThumbnail({ media: id, kind: "video" }),
    ];
    for (const cover of covers) expect(isVideoCover(cover!)).toBe(true);
  });
  it("leaves photos unmarked", () => {
    const photos = [
      fanPostThumbnail({ visibility: "public", assets: [{ id: "a" }], video: { id: "v" } }),
      groupPostThumbnail({ visibility: "public", assets: [{ id: "a", kind: "image" }, { id: "b", kind: "video" }] }),
      noticeThumbnail([image(`/api/public/notice-media/${id}`)]),
      popularPostThumbnail({ source: "group", asset: { id, width: 1, height: 1 } }),
      postMediaThumbnail({ image: id }),
      postMediaThumbnail({ media: id }),
    ];
    for (const photo of photos) expect(isVideoCover(photo!)).toBe(false);
  });
  it("keeps the mark through the schema that reads the post media answer", () => {
    expect(postMediaSchema.parse({ [`group:${id}`]: { media: id, kind: "video" } })[`group:${id}`]).toEqual({ media: id, kind: "video" });
  });
});

describe("search result thumbnails", () => {
  const hits = [{ source: "fan" as const, id }, { source: "notice" as const, id: "1f3a1c52-1111-4222-8333-444455556666" }];
  it("asks with the reader and each source's ids, and leaves a hit without media unchanged", async () => {
    const rpc = vi.fn().mockResolvedValue({ [`fan:${id}`]: { image: id } });
    expect(await withPostThumbnails(rpc, "actor", "ko", hits)).toEqual([{ ...hits[0], thumbnail: `/api/content-assets/${id}?size=thumbnail` }, hits[1]]);
    expect(rpc).toHaveBeenCalledWith("read_public_post_media", { p_actor: "actor", p_fan_ids: [id], p_group_ids: [], p_notice_ids: [hits[1]!.id], p_locale: "ko" });
  });
  it("returns the results unchanged when the function cannot be read", async () => {
    expect(await withPostThumbnails(vi.fn().mockRejectedValue(new Error("missing")), null, "en", hits)).toEqual(hits);
  });
});

describe("home notice row thumbnails", () => {
  const rows = [{ id, slug: "a" }, { id: "1f3a1c52-1111-4222-8333-444455556666", slug: "b" }] as never;
  it("adds the cover to the notice that has media", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { [id]: [image("/images/notices/notice-winner.webp")] }, error: null });
    const result = await new HomeNoticeRepository({ rpc } as never).withThumbnails("ko", rows);
    expect(result.map(row => row.thumbnail)).toEqual(["/images/notices/notice-winner.webp", undefined]);
    expect(rpc).toHaveBeenCalledWith("read_public_home_notice_media", { p_locale: "ko", p_ids: [id, "1f3a1c52-1111-4222-8333-444455556666"] });
  });
  it("keeps the same rows when the function is missing", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "function does not exist" } });
    expect(await new HomeNoticeRepository({ rpc } as never).withThumbnails("ko", rows)).toBe(rows);
  });
});
