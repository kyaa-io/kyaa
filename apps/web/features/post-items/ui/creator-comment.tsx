import type { AppLocale } from "@/i18n/locales";
import type { PhotoSet } from "@/features/media/domain/public-image";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanText } from "@/components/fan-ui/fan-text";
import styles from "./post-items.module.css";

/** The creator whose post it is, for the note under an item or a place. */
export type PostCreator = Readonly<{ slug: string; name: string; image: string; photos?: PhotoSet }>;

/** What the creator wrote about one item or place (Figma 2:41): face 28, "…의 한마디" and the words as typed, on one soft panel. */
export function CreatorComment({ comment, creator, locale }: { comment: string; creator?: PostCreator; locale: AppLocale }) {
  const t = postItemCopy(locale);
  return <div className={styles.comment} data-creator-comment="">
    {creator && <CreatorAvatar slug={creator.slug} src={creator.image} photos={creator.photos} size={28} />}
    <div className={styles.commentText}><FanText role="label">{creator ? t("noteBy", creator.name) : t("note")}</FanText><FanText as="p" role="meta" className={styles.commentBody}>{comment}</FanText></div>
  </div>;
}
