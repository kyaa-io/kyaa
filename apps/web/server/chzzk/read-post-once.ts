import { cache } from "react";
import { readChzzkPost } from "@/server/chzzk/community";

/** One CHZZK post read per request: the /c/[slug] layout (which decides 404 before anything is sent) and the post page share it. */
export const readChzzkPostOnce = cache((postId: string, channelId: string) => readChzzkPost(postId, undefined, channelId));
