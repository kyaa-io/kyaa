import { z } from "zod";
import type { JSONContent } from "@tiptap/core";
import { noticeMedia, noticePoster } from "@/components/notice/notice-media";
import { paragraphSourceCover } from "@/components/notice/source-cover";
import { isPrivateNoticeImage, isStaticNoticeImage } from "@/server/notice/notice-domain";
import type { PopularPost } from "@/features/popular-board/domain/popular-posts";
import type { FeedItem } from "./feed";

/** 글 목록 썸네일: 글의 첫 사진이나 영상 한 장의 주소. 없으면 null이고 목록 행은 사진 칸 없이 글자만 보인다.
 * 목록의 `<img>`는 로그인 정보를 보내지 않으므로 공개 글만 주소를 만든다. */

/** 영상 표지는 주소 끝에 이 표시를 단다. 목록 응답은 주소 문자열 하나만 나르고 스키마가 strict라, 칸을 더하면 열려 있던 옛 화면이 목록을 못 읽는다.
 * `#` 뒤는 서버로 가지 않으므로 같은 파일이고 같은 캐시다. 공통 `FanPostThumb`가 이 표시를 보고 ▶를 그린다. */
const VIDEO_MARK = "#video";
const videoCover = (src: string) => `${src}${VIDEO_MARK}`;
export const isVideoCover = (src: string) => src.endsWith(VIDEO_MARK);

export const contentAssetThumbnail = (id: string) => `/api/content-assets/${id}?size=thumbnail`;
export const fanVideoThumbnail = (id: string) => videoCover(`/api/fan-posts/media/${id}?variant=thumbnail`);
export const groupMediaThumbnail = (id: string) => `/api/groups/media/${id}?variant=thumbnail`;

export function fanPostThumbnail(post: Readonly<{ visibility: string; assets?: readonly Readonly<{ id: string }>[]; video?: Readonly<{ id: string }> | null }>): string | null {
  if (post.visibility !== "public") return null;
  if (post.assets?.[0]) return contentAssetThumbnail(post.assets[0].id);
  return post.video ? fanVideoThumbnail(post.video.id) : null;
}

export function groupPostThumbnail(post: Readonly<{ visibility: string; assets?: readonly Readonly<{ id: string; kind?: string }>[] }>): string | null {
  if (post.visibility !== "public") return null;
  const first = post.assets?.find(asset => asset.kind !== "video") ?? post.assets?.[0];
  if (!first) return null;
  return first.kind === "video" ? videoCover(groupMediaThumbnail(first.id)) : groupMediaThumbnail(first.id);
}

const youtubeCover = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const publicNoticeMedia = /^\/api\/public\/notice-media\/[0-9a-f-]{36}$/i;
const httpsUrl = (value: unknown): value is string => typeof value === "string" && value.startsWith("https://") && URL.canParse(value);

function nodeThumbnail(node: Readonly<Record<string, unknown>>, privateImages: boolean): string | null {
  const attrs = (node.attrs ?? {}) as Record<string, unknown>;
  const src = attrs.src;
  if (node.type === "image") {
    if (isStaticNoticeImage(src) || httpsUrl(src)) return src;
    if (isPrivateNoticeImage(src)) return privateImages ? `${src}?size=thumbnail` : null;
    return typeof src === "string" && publicNoticeMedia.test(src) ? `${src}?variant=thumbnail` : null;
  }
  // A post brought over from Instagram or TikTok: the cover the server added to its address line (`source-cover.ts`).
  const sourceCover = node.type === "paragraph" ? paragraphSourceCover(node as JSONContent) : null;
  if (sourceCover) return videoCover(`${sourceCover.image}?variant=thumbnail`);
  const cover = videoNodeCover(node.type, attrs);
  return cover ? videoCover(cover) : null;
}

function videoNodeCover(type: unknown, attrs: Readonly<Record<string, unknown>>): string | null {
  if (type === "video") {
    return typeof attrs.poster === "string" && attrs.poster.startsWith("/api/public/notice-media/") ? attrs.poster : null;
  }
  if (type === "noticeMedia") {
    const media = noticeMedia(attrs.src);
    if (media?.kind === "youtube") return youtubeCover(media.src.slice(media.src.lastIndexOf("/") + 1));
    return media ? noticePoster(attrs.poster) : null;
  }
  if (type === "externalVideo") {
    if (attrs.state === "unavailable") return null;
    if (httpsUrl(attrs.poster)) return attrs.poster;
    const media = noticeMedia(attrs.src);
    return media?.kind === "youtube" ? youtubeCover(media.src.slice(media.src.lastIndexOf("/") + 1)) : null;
  }
  return null;
}

/** 공지 본문(문서 또는 문서 순서대로 뽑은 미디어 노드 목록)에서 목록에 쓸 수 있는 첫 사진·영상 표지.
 * `privateImages`는 누구나 읽는 공개 공지의 첨부 사진(`/api/content-assets/<id>`)에만 켠다. */
export function noticeThumbnail(body: unknown, { privateImages = false }: { privateImages?: boolean } = {}): string | null {
  if (Array.isArray(body)) {
    let video: string | null = null;
    for (const child of body) {
      const found = noticeThumbnail(child, { privateImages });
      if (found && !isVideoCover(found)) return found;
      video ??= found;
    }
    return video;
  }
  if (!body || typeof body !== "object") return null;
  const node = body as Record<string, unknown>;
  return nodeThumbnail(node, privateImages) ?? noticeThumbnail(node.content ?? null, { privateImages });
}

export function feedItemThumbnail(item: FeedItem): string | null {
  if (item.kind === "fan_post") return fanPostThumbnail(item);
  if (item.kind === "notice") return noticeThumbnail(item.body, { privateImages: item.visibility === "public" });
  return item.kind === "chzzk" ? item.images[0]?.url ?? null : null;
}

/** 인기글: 응답의 첫 사진, 사진이 없는 글은 서버가 붙인 영상 표지(`thumbnailUrl`). */
export function popularPostThumbnail(post: Pick<PopularPost, "source" | "asset" | "thumbnailUrl">): string | null {
  if (!post.asset) return post.thumbnailUrl ?? null;
  return post.source === "group" ? groupMediaThumbnail(post.asset.id) : contentAssetThumbnail(post.asset.id);
}

/** `kind`는 모임 첨부(`media`)가 영상일 때만 온다. */
export const postMediaSchema = z.record(z.string(), z.object({ image: z.uuid().optional(), video: z.uuid().optional(), media: z.uuid().optional(), kind: z.literal("video").optional(), nodes: z.array(z.unknown()).optional() }));

/** `read_public_post_media`의 한 항목을 목록 썸네일 주소로 바꾼다. */
export function postMediaThumbnail(media: Readonly<{ image?: string; video?: string; media?: string; kind?: "video"; nodes?: unknown }> | undefined): string | null {
  if (!media) return null;
  if (media.image) return contentAssetThumbnail(media.image);
  if (media.video) return fanVideoThumbnail(media.video);
  if (media.media) return media.kind === "video" ? videoCover(groupMediaThumbnail(media.media)) : groupMediaThumbnail(media.media);
  return noticeThumbnail(media.nodes, { privateImages: true });
}
