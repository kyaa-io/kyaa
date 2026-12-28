import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AuthError } from "@/features/auth/domain/auth-errors";
import { createOfficialMediaHandler, createStoredFileCheck } from "./official-media-route";
import { readExternalVideoThumbnail } from "./external-video-thumbnail";
vi.mock("./external-video-thumbnail", () => ({ readExternalVideoThumbnail: vi.fn(async () => null) }));
const id = "10000000-0000-4000-8000-000000000001", asset = "20000000-0000-4000-8000-000000000002";
const notice = { id, slug: "official-post", title: "Official", pinned: false, kind: "standard", postType: "artist_post", visibility: "members", revision: 1, publishedAt: "2026-09-01T00:00:00Z" };
const rpc = vi.fn(), authorize = vi.fn(async (token: string | null) => { if (token !== "Bearer valid") throw new AuthError("AUTHENTICATION_REQUIRED",401,"invalid"); return { appUserId: id }; });
const run = createOfficialMediaHandler({ rpc, authorize });
beforeEach(() => { rpc.mockReset().mockResolvedValue({}); authorize.mockClear(); vi.mocked(readExternalVideoThumbnail).mockReset().mockResolvedValue(null); });
it("resolves a notice video's real cover only after the notice is authorized", async () => {
  const href = "https://www.instagram.com/reel/DeRosgtTOQo/", image = `/api/public/notice-media/${asset}?variant=thumbnail`;
  rpc.mockResolvedValueOnce({ notices: [notice], hasMore: false }).mockResolvedValueOnce({ ...notice, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "가을 메이크업", marks: [{ type: "link", attrs: { href } }] }] }] } });
  rpc.mockResolvedValue({ [href]: image });
  const response = await run(new Request("https://byus.test/api"), "elina");
  expect((await response.json()).items[0]).toMatchObject({ href: "/c/elina/notices/official-post", videoSourceHref: href, image, kind: "videos" });
  expect(readExternalVideoThumbnail).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenLastCalledWith("read_public_video_thumbnails", { p_hrefs: [href] });
  rpc.mockResolvedValueOnce({ notices: [notice], hasMore: false }).mockResolvedValueOnce(null);
  vi.mocked(readExternalVideoThumbnail).mockClear();
  await run(new Request("https://byus.test/api"), "elina");
  expect(readExternalVideoThumbnail).not.toHaveBeenCalled();
});
it("returns the two verified TikTok covers without depending on oEmbed availability", async () => {
  const ids = ["7690854938997558549", "7689367463607192852"];
  rpc.mockResolvedValueOnce({ notices: [notice], hasMore: false }).mockResolvedValueOnce({ ...notice, body: { type: "doc", content: [{ type: "paragraph", content: ids.map(id => ({ type: "text", text: "이퓨 영상", marks: [{ type: "link", attrs: { href: `https://www.tiktok.com/@ifewknow/video/${id}` } }] })) }] } });
  const data = await (await run(new Request("https://byus.test/api"), "ifewknow")).json();
  expect(data.items.map((item: { image: string }) => item.image)).toEqual(ids.map(id => `/images/media/tiktok/${id}.jpg`));
  expect(readExternalVideoThumbnail).not.toHaveBeenCalled();
});
it("reauthorizes every notice, returns only private asset IDs, filters channel links, and keeps pagination", async () => {
  rpc.mockResolvedValueOnce({ notices: [notice], hasMore: true }).mockResolvedValueOnce({ ...notice, body: { type: "doc", content: [
    { type: "image", attrs: { src: `/api/content-assets/${asset}`, alt: "Photo" } },
    { type: "paragraph", content: [{ type: "text", text: "Video", marks: [{ type: "link", attrs: { href: "https://www.youtube.com/watch?v=abcdefghijk" } }] }, { type: "text", text: "Channel", marks: [{ type: "link", attrs: { href: "https://www.youtube.com/@creator" } }] }] },
  ] } });
  const response = await run(new Request("https://byus.test/api?locale=en", { headers: { authorization: "Bearer valid" } }), "artist");
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("private, no-store");
  const data = await response.json(); expect(data.items).toHaveLength(2); expect(data.items[0]).toMatchObject({ image: null, asset: { id: asset }, href: "/c/artist/notices/official-post" }); expect(data.items[1].kind).toBe("videos"); expect(data.nextCursor).toBeTruthy();
  expect(rpc).toHaveBeenNthCalledWith(2, "read_fan_notice", { p_app_user_id: id, p_slug: "artist", p_notice_slug: "official-post", p_locale: "en" });
});
it("removes content revoked between list and detail and rejects invalid supplied auth", async () => {
  rpc.mockResolvedValueOnce({ notices: [notice], hasMore: false }).mockResolvedValueOnce(null);
  expect(await (await run(new Request("https://byus.test/api"), "artist")).json()).toEqual({ items: [], nextCursor: null });
  rpc.mockClear(); expect((await run(new Request("https://byus.test/api", { headers: { authorization: "Bearer bad" } }), "artist")).status).toBe(401); expect(rpc).not.toHaveBeenCalled();
});
it.each([true, false])("continues a media page with the notice pinned boundary %s", async pinned => {
  const firstNotice = { ...notice, pinned };
  const nextNotice = { ...notice, id: "30000000-0000-4000-8000-000000000003", slug: "next-post", publishedAt: pinned ? "2026-09-20T00:00:00Z" : "2026-08-20T00:00:00Z" };
  rpc.mockResolvedValueOnce({ notices: [firstNotice], hasMore: true }).mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ notices: [nextNotice], hasMore: false }).mockResolvedValueOnce({ ...nextNotice, body: { type: "doc", content: [{ type: "image", attrs: { src: `/api/content-assets/${asset}`, alt: "Next photo" } }] } });
  const first = await (await run(new Request("https://byus.test/api?locale=en", { headers: { authorization: "Bearer valid" } }), "artist")).json();
  expect(first.items).toEqual([]);
  expect(JSON.parse(Buffer.from(first.nextCursor, "base64url").toString("utf8"))).toEqual({ at: firstNotice.publishedAt, id, pinned });
  const second = await run(new Request(`https://byus.test/api?locale=en&cursor=${first.nextCursor}`, { headers: { authorization: "Bearer valid" } }), "artist");
  expect(second.status).toBe(200);
  expect(rpc).toHaveBeenNthCalledWith(1, "read_fan_notices", { p_app_user_id: id, p_slug: "artist", p_locale: "en", p_before: null, p_before_id: null, p_limit: 10, p_before_pinned: null });
  expect(rpc).toHaveBeenNthCalledWith(3, "read_fan_notices", { p_app_user_id: id, p_slug: "artist", p_locale: "en", p_before: firstNotice.publishedAt, p_before_id: id, p_limit: 10, p_before_pinned: pinned });
  expect(await second.json()).toMatchObject({ items: [{ title: "Official", date: nextNotice.publishedAt, href: "/c/artist/notices/next-post" }], nextCursor: null });
});
it("lists a photo only when the stored read hands its file to the same reader, so a guest gallery never gets a card it cannot open", async () => {
  const unreadable = "40000000-0000-4000-8000-000000000004";
  const body = { type: "doc", content: [
    { type: "image", attrs: { src: `/api/content-assets/${asset}`, alt: "Open photo" } },
    { type: "image", attrs: { src: `/api/content-assets/${unreadable}`, alt: "Detached photo" } },
  ] };
  rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === "read_fan_notices") return { notices: [notice], hasMore: false };
    if (name === "read_fan_notice") return { ...notice, body };
    if (name === "read_content_asset") return args.p_asset_id === asset ? { storagePath: "x", mimeType: "image/webp" } : null;
    return {};
  });
  const data = await (await run(new Request("https://byus.test/api?locale=ko"), "artist")).json();
  expect(data.items.map((item: { asset: { id: string } }) => item.asset.id)).toEqual([asset]);
  expect(rpc).toHaveBeenCalledWith("read_content_asset", { p_app_user_id: null, p_asset_id: asset });
  expect(rpc).toHaveBeenCalledWith("read_content_asset", { p_app_user_id: null, p_asset_id: unreadable });
  const signedIn = await (await run(new Request("https://byus.test/api?locale=ko", { headers: { authorization: "Bearer valid" } }), "artist")).json();
  expect(signedIn.items).toHaveLength(1);
  expect(rpc).toHaveBeenCalledWith("read_content_asset", { p_app_user_id: id, p_asset_id: unreadable });
});
it("answers an empty list, not an error, when every attached photo is unreadable", async () => {
  rpc.mockImplementation(async (name: string) => {
    if (name === "read_fan_notices") return { notices: [notice], hasMore: false };
    if (name === "read_fan_notice") return { ...notice, body: { type: "doc", content: [{ type: "image", attrs: { src: `/api/content-assets/${asset}`, alt: "Photo" } }] } };
    return null;
  });
  const response = await run(new Request("https://byus.test/api"), "artist");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ items: [], nextCursor: null });
});
it("leaves out a readable photo whose bytes are not in the file store, and keeps the one that is", async () => {
  const lost = "50000000-0000-4000-8000-000000000005";
  const pathOf = (assetId: string) => `${id}/${assetId}.webp`;
  rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === "read_fan_notices") return { notices: [notice], hasMore: false };
    if (name === "read_fan_notice") return { ...notice, body: { type: "doc", content: [
      { type: "image", attrs: { src: `/api/content-assets/${asset}`, alt: "Stored photo" } },
      { type: "image", attrs: { src: `/api/content-assets/${lost}`, alt: "Lost photo" } },
    ] } };
    if (name === "read_content_asset") return { storagePath: pathOf(String(args.p_asset_id)), mimeType: "image/webp" };
    return {};
  });
  const storedFileExists = vi.fn(async (storagePath: string) => storagePath !== pathOf(lost));
  const data = await (await createOfficialMediaHandler({ rpc, authorize, storedFileExists })(new Request("https://byus.test/api"), "artist")).json();
  expect(data.items.map((item: { asset: { id: string } }) => item.asset.id)).toEqual([asset]);
  expect(storedFileExists).toHaveBeenCalledWith(pathOf(lost));
});
it("answers each stored path once while the answer is fresh, rechecks a missing file sooner, and never hides a photo because storage was unavailable", async () => {
  let clock = 0; const head = vi.fn(async (_path: string) => 200);
  const exists = createStoredFileCheck(head, () => clock);
  expect(await exists("a")).toBe(true); expect(await exists("a")).toBe(true);
  expect(head).toHaveBeenCalledTimes(1);
  head.mockResolvedValue(404);
  expect(await exists("b")).toBe(false); expect(await exists("b")).toBe(false);
  expect(head).toHaveBeenCalledTimes(2);
  head.mockResolvedValue(200); clock = 61_000;
  expect(await exists("b")).toBe(true); expect(await exists("a")).toBe(true);
  expect(head).toHaveBeenCalledTimes(3);
  head.mockResolvedValue(503);
  expect(await exists("c")).toBe(true); expect(await exists("c")).toBe(true);
  head.mockRejectedValue(new Error("timeout"));
  expect(await exists("d")).toBe(true);
  expect(head).toHaveBeenCalledTimes(6);
});
