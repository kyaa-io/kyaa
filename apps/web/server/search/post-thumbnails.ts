import { postMediaSchema, postMediaThumbnail } from "@/features/fan-posts/domain/post-thumbnail";

type Hit = Readonly<{ source: "fan" | "group" | "notice"; id: string }>;

/** Adds each search hit's first photo or video cover. Thumbnails are extra: when they cannot be read (the app is deployed
 * before the function) the results are returned unchanged. */
export async function withPostThumbnails<T extends Hit>(
  rpc: (name: string, params: Record<string, unknown>) => PromiseLike<unknown>,
  actor: string | null, locale: "ko" | "en", items: T[],
): Promise<(T & { thumbnail?: string })[]> {
  if (!items.length) return items;
  const ids = (source: Hit["source"]) => items.flatMap(item => item.source === source ? [item.id] : []);
  try {
    const media = postMediaSchema.parse(await rpc("read_public_post_media", {
      p_actor: actor, p_fan_ids: ids("fan"), p_group_ids: ids("group"), p_notice_ids: ids("notice"), p_locale: locale,
    }));
    return items.map(item => {
      const thumbnail = postMediaThumbnail(media[`${item.source}:${item.id}`]);
      return thumbnail ? { ...item, thumbnail } : item;
    });
  } catch {
    return items;
  }
}
