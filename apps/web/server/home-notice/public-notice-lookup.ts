import { cache } from "react";
import { createPublicHomeNoticeRepository } from "./home-notice-dependencies";
import { noticeSlugSchema } from "../notice/notice-domain";

/** The published notice behind /notices/[slug], or null. The layout above the loading boundary asks first (an unknown address
 * answers 404 before the first bytes) and the page asks again; React.cache makes it one read per request. */
export const loadPublishedHomeNotice = cache(async (slug: string, locale: "ko" | "en") =>
  noticeSlugSchema.safeParse(slug).success ? createPublicHomeNoticeRepository().findPublished(locale, slug) : null);
