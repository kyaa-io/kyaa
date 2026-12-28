"use client";
import type { AppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/components__notice__notice-body";
import { translate } from "@/i18n/messages";
import { renderToReactElement } from "@tiptap/static-renderer/pm/react";
import type { JSONContent } from "@tiptap/core";
import React, { createContext, useContext, useMemo, type ReactNode } from "react";
import { TranslationControl, useAutomaticTranslation } from "@/features/content-safety/ui/use-automatic-translation";
import { mayOfferTranslation } from "@/features/content-safety/domain/translation-eligibility";
import { useTranslationOffers } from "@/features/content-safety/ui/translation-detector";
import type { TiptapDocument } from "../../server/notice/notice-domain";
import { noticeMedia, noticePoster } from "./notice-media";
import { noticeExtensions } from "./tiptap-extensions";
import { Node } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { ContentAssetImage } from "@/features/content-safety/ui/content-asset";
import { bodyImageShape } from "@/features/content-safety/domain/image-shape";
import { isPrivateNoticeImage } from "@/server/notice/notice-domain";
import { BodyLink } from "@/features/content-safety/ui/linkified-text";
import { linkifyDocument } from "@/features/content-safety/domain/linkify";
import { LINK_CARD_NODE, showLinkCards, type LinkCard } from "./link-card";
import { SOURCE_COVER_NODE, SOURCE_LINK_NODE, showSourceCovers, sourceHandle, sourcePlatform } from "./source-cover";
import { FanIcon } from "../fan-ui/fan-icon";
import { FanSurface } from "../fan-ui/fan-surface";
import { ArrowUpRight, Play } from "../fan-ui/fan-icons";
import Link from "../fan-ui/hover-prefetch-link";
import { FanText } from "../fan-ui/fan-text";
import { RichIsland, stableTree } from "@/components/editor/stable-tree";
import { originalContentProps } from "@/i18n/hangul";
import { OriginalMark } from "@/features/content-safety/ui/original-content";
import { isSamePost } from "@/features/post-items/domain/lead-media";
import { PostItemsImageFrame, useCoverOriginal } from "@/features/post-items/ui/post-items";
import styles from "./notice-detail.module.css";

type SharedNoticeTranslation = { title: string; document: TiptapDocument; translation: Omit<ReturnType<typeof useAutomaticTranslation>, "observeElement">; observeElement: ReturnType<typeof useAutomaticTranslation>["observeElement"] };
const SharedTranslation = createContext<SharedNoticeTranslation | null>(null);

export function NoticeBody(props: { document: TiptapDocument; locale: AppLocale; adminPreview?: boolean; operatorChannelId?: string }) {
  const shared = useContext(SharedTranslation);
  if (shared && !props.adminPreview) return <div ref={shared.observeElement} lang={shared.translation.showing ? props.locale : undefined} {...(shared.translation.eligible ? originalContentProps(documentText(shared.document), props.locale) : {})}><RenderedNoticeBody {...props} document={shared.document} /></div>;
  return props.adminPreview ? <RenderedNoticeBody {...props} /> : <TranslatedNoticeBody {...props} />;
}

/** Title and body follow one translation state: one request, one 번역/원문 toggle. The source document and title are never mutated. */
export function NoticeTranslation({ title, document, locale, children }: { title: string; document: TiptapDocument; locale: AppLocale; children: ReactNode }) {
  // The title is never translated: it is shown as written. Only the body takes part in the translation.
  const texts = useNoticeTexts(document, locale);
  const { observeElement, ...translation } = useAutomaticTranslation({ texts, locale });
  const translatedDocument = useMemo(() => applyNoticeTranslation(document, texts, translation.showing ? translation.texts : null), [document, texts, translation.showing, translation.texts]);
  return <SharedTranslation.Provider value={{ title, document: translatedDocument, translation, observeElement }}>{children}</SharedTranslation.Provider>;
}

export function NoticeTitle({ locale, className }: { locale: AppLocale; className?: string }) {
  const shared = useContext(SharedTranslation);
  if (!shared) return null;
  const original = originalContentProps(shared.title, locale);
  return <><h1 className={className} translate={original["data-original-content"] === "" ? "no" : undefined} {...original}>{shared.title}</h1>{original["data-original-content"] === "" && <OriginalMark kind="original" locale={locale} className={styles.originalMark} />}</>;
}

export function NoticeTranslationControl({ locale }: { locale: AppLocale }) {
  const shared = useContext(SharedTranslation);
  return shared ? <TranslationControl locale={locale} translation={shared.translation} /> : null;
}

function documentText(document: TiptapDocument) {
  const parts: string[] = [];
  const read = (node: JSONContent) => { if (node.text) parts.push(node.text); node.content?.forEach(read); };
  read(document as JSONContent);
  return parts.join(" ");
}

function collectNoticeTexts(document: TiptapDocument, locale: AppLocale) {
  const result: string[] = [];
  const collect = (node: JSONContent) => {
    if (node.type === "text" && node.text && !node.marks?.some(mark => mark.type === "code") && mayOfferTranslation(node.text, locale) && !result.includes(node.text)) result.push(node.text);
    node.content?.forEach(collect);
  };
  collect(document as JSONContent);
  return result;
}

/** Body texts that may be translated. Text that needs language detection joins the list only once the detector has arrived and says it is another language. */
function useNoticeTexts(document: TiptapDocument, locale: AppLocale) {
  const candidates = useMemo(() => collectNoticeTexts(document, locale), [document, locale]);
  const offers = useTranslationOffers(candidates, locale);
  return useMemo(() => candidates.filter((_, index) => offers[index]), [candidates, offers]);
}

function applyNoticeTranslation(document: TiptapDocument, texts: readonly string[], translated: readonly string[] | null): TiptapDocument {
  if (!translated) return document;
  const replacements = new Map(texts.map((text, index) => [text, translated[index]]));
  const replace = (node: JSONContent): JSONContent => ({ ...node,
    ...(node.type === "text" && node.text && !node.marks?.some(mark => mark.type === "code") && replacements.has(node.text) ? { text: replacements.get(node.text) } : {}),
    ...(node.content ? { content: node.content.map(replace) } : {}),
  });
  return replace(document as JSONContent) as TiptapDocument;
}

function TranslatedNoticeBody({ document, locale }: { document: TiptapDocument; locale: AppLocale }) {
  const texts = useNoticeTexts(document, locale);
  const { observeElement, ...translation } = useAutomaticTranslation({ texts, locale });
  const translatedDocument = useMemo(() => applyNoticeTranslation(document, texts, translation.showing ? translation.texts : null), [document, texts, translation.showing, translation.texts]);
  return <div ref={observeElement} lang={translation.showing ? locale : undefined} data-original-scope={translation.eligible ? "" : undefined} {...(translation.eligible ? originalContentProps(documentText(translatedDocument), locale) : {})}>
    <RenderedNoticeBody document={translatedDocument} locale={locale} />
    <TranslationControl locale={locale} translation={translation} />
  </div>;
}

/** Only the reader's copy holds this node (`showLinkCards`); the editor and the stored document never do. */
const linkCardNode = Node.create({ name: LINK_CARD_NODE, group: "block", atom: true, addAttributes: () => ({ href: { default: "" }, title: { default: "" }, siteName: { default: "" }, image: { default: "" }, width: { default: null }, height: { default: null } }) });
const sourceCoverNode = Node.create({ name: SOURCE_COVER_NODE, group: "block", atom: true, addAttributes: () => ({ href: { default: "" }, image: { default: "" } }) });
const sourceLinkNode = Node.create({ name: SOURCE_LINK_NODE, group: "block", atom: true, addAttributes: () => ({ href: { default: "" } }) });
const readerExtensions = [...noticeExtensions, linkCardNode, sourceCoverNode, sourceLinkNode];

const viewOnLabel = (locale: AppLocale, platform: string) => locale === "ko" ? `${platform}에서 보기` : locale === "mn" ? `${platform} дээр үзэх` : translate(locale, localizedMessages.mSourceViewOn, "View on {0}", [platform]);

/** The cover kyaa mirrored from the post, at the top of a post that has no picture of its own. The video plays on the source site. */
function SourceCover({ href, image, label }: { href: string; image: string; label: string }) {
  return <Link className={styles.sourceCover} href={href} prefetch={false} target="_blank" rel="noopener noreferrer" aria-label={label} data-source-cover="" data-outbound-placement="content" data-outbound-kind="external">
    <img src={image} alt="" width={1080} height={1920} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
    <span className={styles.sourcePlay} aria-hidden="true"><FanIcon icon={Play} size={20} filled /></span>
  </Link>;
}

/** The post's address line as its source: platform mark, account, where the link goes. One link. */
function SourceLink({ href, locale, newWindowLabel }: { href: string; locale: AppLocale; newWindowLabel: string }) {
  const platform = sourcePlatform(href)!, handle = sourceHandle(href), action = viewOnLabel(locale, platform), { coverOriginal } = useCoverOriginal();
  if (coverOriginal && isSamePost(href, coverOriginal)) return null;
  return <FanSurface as="div" appearance="list" className={styles.sourceCard}><Link className={styles.sourceLink} href={href} prefetch={false} target="_blank" rel="noopener noreferrer" aria-label={[handle, action, newWindowLabel].filter(Boolean).join(", ")} data-source-link="" data-outbound-placement="content" data-outbound-kind="external">
    <img src={`/images/guest-home/${platform.toLowerCase()}.svg`} alt="" width={24} height={24} />
    <span className={styles.sourceLinkText}><FanText role="item" className={styles.sourceLinkName}>{handle ?? platform}</FanText><FanText role="meta">{action}</FanText></span>
    <FanIcon icon={ArrowUpRight} size={20} />
  </Link></FanSurface>;
}

/** An article line as a preview: the picture in its own shape (the server keeps it no taller than a square), two-line title, source name. One link. */
function ArticleCard({ card, newWindowLabel }: { card: LinkCard; newWindowLabel: string }) {
  return <Link className={styles.linkCard} href={card.href} prefetch={false} target="_blank" rel="noopener noreferrer" aria-label={`${card.title}, ${card.siteName}, ${newWindowLabel}`} data-link-card="" data-outbound-placement="content" data-outbound-kind="external">
    <img src={card.image} alt={card.title} width={card.width ?? 960} height={card.height ?? 504} loading="lazy" />
    <span className={styles.linkCardText}><FanText role="item" className={styles.linkCardTitle}>{card.title}</FanText><FanText role="meta" className={styles.linkCardSite}>{card.siteName}</FanText></span>
  </Link>;
}

/** A paragraph that is one web address and nothing else (the link line). Only there may the link reach past its text to a 44px touch area: no other text shares the line. */
function isLinkLine(paragraph: ProseMirrorNode) {
  if (paragraph.childCount === 0) return false;
  let href: unknown = null;
  let linkOnly = true;
  paragraph.forEach((child) => {
    const link = child.marks.find((mark) => mark.type.name === "link");
    if (!child.isText || !link || (href !== null && link.attrs.href !== href)) linkOnly = false;
    else href = link.attrs.href;
  });
  return linkOnly;
}

/** `BodyLink` receives the renderer's children, so it stays a component and its children are flattened. `ArticleCard` holds a link with state. */
const KEPT = [BodyLink, ArticleCard, SourceCover, SourceLink];
function RenderedNoticeBody({ document, locale, adminPreview = false, operatorChannelId }: { document: TiptapDocument; locale: AppLocale; adminPreview?: boolean; operatorChannelId?: string }) {
  const newWindowLabel = locale === "ko" ? "새 창" : translate(locale, localizedMessages.m78f7fe6d9b7c, "opens in a new window");
  // `stableTree`: the renderer's wrappers become plain tags, so a later render (a translation switch, a reaction, a re-read) keeps every
  // image node mounted and changes only the text that differs.
  const tree = useMemo(() => { let imageIndex = 0; return stableTree(renderToReactElement({
    content: linkifyDocument(showSourceCovers(showLinkCards(document as JSONContent))),
    extensions: readerExtensions,
    options: {
      nodeMapping: {
        paragraph: ({ node, children }) => <p data-link-line={isLinkLine(node) ? "" : undefined}>{children}</p>,
        // The shared catalog answers English for Mongolian; the card's spoken name is written for all 13 languages.
        [LINK_CARD_NODE]: ({ node }) => <ArticleCard card={node.attrs as LinkCard} newWindowLabel={locale === "mn" ? "шинэ цонхонд нээгдэнэ" : newWindowLabel} />,
        [SOURCE_COVER_NODE]: ({ node }) => <SourceCover href={node.attrs.href} image={node.attrs.image} label={[viewOnLabel(locale, sourcePlatform(node.attrs.href)!), locale === "mn" ? "шинэ цонхонд нээгдэнэ" : newWindowLabel].join(", ")} />,
        [SOURCE_LINK_NODE]: ({ node }) => <SourceLink href={node.attrs.href} locale={locale} newWindowLabel={locale === "mn" ? "шинэ цонхонд нээгдэнэ" : newWindowLabel} />,
        noticeMedia: ({ node }) => {
          const media = noticeMedia(node.attrs.src);
          if (!media) return null;
          return media.kind === "youtube"
            ? <iframe src={media.src} title="YouTube" allowFullScreen className={styles.youtube} />
            : <video src={media.src} poster={noticePoster(node.attrs.poster) ?? undefined} controls muted playsInline preload="metadata" className={styles.video} />;
        },
        image: ({ node }) => { const rendered = isPrivateNoticeImage(node.attrs.src)
          ? <RichIsland><ContentAssetImage asset={{ id: node.attrs.src.slice("/api/content-assets/".length), width: node.attrs.width || 960, height: node.attrs.height || 640 }} locale={locale} alt={node.attrs.alt || ""} adminPreview={adminPreview} operatorChannelId={operatorChannelId} /></RichIsland>
          : node.attrs.src.startsWith("/api/public/notice-media/") ? <RichIsland><ContentAssetImage noticeMedia adminPreview={adminPreview} asset={{ id: node.attrs.src.slice("/api/public/notice-media/".length), width: node.attrs.width || 960, height: node.attrs.height || 640 }} locale={locale} alt={node.attrs.alt || ""} /></RichIsland>
          : <img src={node.attrs.src} alt={node.attrs.alt || ""} width={node.attrs.width || undefined} height={node.attrs.height || undefined} data-shape={bodyImageShape(node.attrs.width, node.attrs.height)} loading="lazy" />;
          // The first photo carries the item overlay (post items); every later photo is drawn as before.
          return imageIndex++ === 0 ? <RichIsland><PostItemsImageFrame>{rendered}</PostItemsImageFrame></RichIsland> : rendered; },
      },
      markMapping: {
        link: ({ mark, children }) => <BodyLink official href={mark.attrs.href} newWindowLabel={newWindowLabel}>{children}</BodyLink>,
      },
    },
  }), KEPT); }, [document, locale, adminPreview, operatorChannelId, newWindowLabel]);
  return <div className={styles.body}>{tree}</div>;
}
