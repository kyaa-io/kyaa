"use client";
import { useRef, useState, type ReactNode } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSheet, type FanDialogPrimary, type FanSheetProps } from "@/components/fan-ui/fan-dialog";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { ChevronLeft, ChevronRight, Plus, ArrowLeft } from "@/components/fan-ui/fan-icons";
import { FanItemThumb, FanListRow } from "@/components/fan-ui/fan-item-row";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanState } from "@/components/fan-ui/fan-state";
import { FanText } from "@/components/fan-ui/fan-text";
import { closeFanToast, showFanToast } from "@/components/fan-ui/fan-toast";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { GroupRequestError } from "@/features/groups/ui/use-group-resource";
import { dailyCategoryOrder, itemPhotoSrc } from "@/features/post-items/domain/post-items";
import { categoryIcon, ItemFacts, ItemSource } from "@/features/post-items/ui/item-detail";
import { kindName } from "@/features/post-items/ui/post-items";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import type { AppLocale } from "@/i18n/locales";
import { myItemResultSchema, type MyCreatorPosts, type MyItem, type MyPost, type MyPostState } from "../domain/my-posts";
import { ChoiceChips, useItemForm, type ItemFormTarget } from "./my-item-form";
import type { MyPostsState } from "./use-my-posts";
import styles from "./my-posts.module.css";

const kindTitle = { place: "place", food: "food", beauty: "applied", fashion: "fashion" } as const;
const day = (value: string, locale: AppLocale) => new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(value));

function Picture({ post }: { post: MyPost }) {
  return <span className={styles.picture}>{post.picture && <img src={post.picture.src} alt="" width={48} height={64} loading="lazy" decoding="async" referrerPolicy="no-referrer" />}</span>;
}

function PostLine({ post, locale, withKinds }: { post: MyPost; locale: AppLocale; withKinds?: boolean }) {
  const kinds = withKinds ? dailyCategoryOrder.map(category => ({ category, count: post.items.filter(item => item.category === category).length }))
    .filter(kind => kind.count > 0).map(kind => `${kindName(kind.category, locale)} ${kind.count}`) : [];
  return <>
    <Picture post={post} />
    <span className={styles.lines}>
      <FanText role="item" className={styles.clip}>{post.text}</FanText>
      <FanText role="meta" className={styles.clip}>{[...kinds, day(post.publishedAt, locale)].join(" · ")}</FanText>
    </span>
  </>;
}

const thumb = (item: MyItem, size: 64 | 96) => <FanItemThumb src={itemPhotoSrc(item.imageUrl)} original={item.imageUrl} size={size} fallback={<FanIcon icon={categoryIcon[item.category]} size={24} />} />;

/** One item with who it is from, and a way to correct it. */
function ItemLine({ item, locale, name, onEdit }: { item: MyItem; locale: AppLocale; name: string; onEdit: () => void }) {
  return <li className={styles.itemLine} data-row="" data-my-item={item.id}>
    {thumb(item, 64)}
    <ItemFacts item={item} locale={locale}><ItemSource item={item} locale={locale} creatorName={name} /></ItemFacts>
    <FanAction variant="text" size="sm" onClick={onEdit}>{dailyCopy(locale)("editTitle")}</FanAction>
  </li>;
}

/** The values a fan will read under the creator's name, shown before "That's right". */
function ItemDetails({ item, locale }: { item: MyItem; locale: AppLocale }) {
  const t = dailyCopy(locale);
  const rows = ([["fieldLink", item.linkUrl], ["fieldRegion", item.region], ["fieldAddress", item.address], ["fieldHours", item.hours], ["fieldNote", item.comment]] as const).filter(([, value]) => value);
  if (rows.length === 0) return null;
  return <dl className={styles.details}>{rows.map(([label, value]) => <div key={label}>
    <FanText role="meta" as="dt">{t(label)}</FanText><FanText role="meta" as="dd" className={styles.detailValue}>{value}</FanText>
  </div>)}</dl>;
}

type View = { kind: "list" } | { kind: "post"; postId: string } | { kind: "form"; postId: string; target: ItemFormTarget };
type SheetParts = { title: string; body: ReactNode; primary?: FanDialogPrimary; footer?: ReactNode; onBack?: () => void; figmaNodes: FanSheetProps["figmaNodes"] };

/** The sheet frames of the design (390 · 1440) for the list, one post and the edit form. */
const sheetNodes = {
  list: { handle: "141:1287", head: "141:1288 141:2109", body: "141:1294 141:2115" },
  post: { handle: "141:3714", head: "141:3715 141:4168", body: "141:3725 141:4178", footer: "141:3761 141:4214" },
  form: { handle: "141:5186", head: "141:5187 141:5637", body: "141:5197 141:5647", footer: "141:5232 141:5682" },
} as const;

function Sheet({ onClose, locale, parts }: { onClose: () => void; locale: AppLocale; parts: SheetParts }) {
  const items = postItemCopy(locale);
  return <FanSheet open onOpenChange={next => { if (!next) onClose(); }} closeLabel={items("close")} className={styles.sheet}
    title={parts.onBack ? <span className={styles.backTitle}><FanIconButton aria-label={items("backToList")} onClick={parts.onBack}><FanIcon icon={ArrowLeft} size={20} /></FanIconButton>{parts.title}</span> : parts.title}
    primary={parts.primary} footerStart={parts.footer || undefined} figmaNodes={parts.figmaNodes}>
    <div data-my-posts="">{parts.body}</div>
  </FanSheet>;
}

function FormSheet({ mine, locale, target, onClose, onDone }: { mine: MyPostsState; locale: AppLocale; target: ItemFormTarget; onClose: () => void; onDone: () => void }) {
  const t = dailyCopy(locale);
  const form = useItemForm({ target, mine, locale, onSaved: onDone });
  return <Sheet onClose={onClose} locale={locale} parts={{ figmaNodes: sheetNodes.form, title: t(form.adding ? "addTitle" : "editTitle"), body: form.body, primary: form.primary,
    footer: form.error && <FanText role="meta" as="p" className={styles.error} aria-live="assertive">{form.error}</FanText>,
    // A save whose answer was lost may still be there: read again on the way out.
    onBack: () => { if (!form.back()) { void mine.reload(); onDone(); } } }} />;
}

/** "내 게시물 정보": the posts by state, one post's items to confirm, and the add or edit form — one sheet whose content changes. */
export function MyPostsSheet({ mine, data, locale, startPost, onClose }: { mine: MyPostsState; data: MyCreatorPosts | undefined; locale: AppLocale; startPost?: string; onClose: () => void }) {
  const t = dailyCopy(locale), items = postItemCopy(locale);
  const [view, setView] = useState<View>(startPost ? { kind: "post", postId: startPost } : { kind: "list" });
  const [chip, setChip] = useState<MyPostState>("pending");
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState<"confirm" | "hide" | "undo" | null>(null);
  /** The post being worked on: a re-read may no longer list it among the newest of its new group. */
  const [kept, setKept] = useState<MyPost | null>(() => data?.posts.find(entry => entry.id === startPost) ?? null);
  /** One id for each change asked of a version of an item, kept until it is answered: pressed again after a lost answer, the server
   * knows the same request and no other. */
  const asked = useRef(new Map<string, string>());

  if (view.kind === "form") return <FormSheet mine={mine} locale={locale} target={view.target} onClose={onClose} onDone={() => setView({ kind: "post", postId: view.postId })} />;

  const name = data ? creatorName(data.creator.slug, locale, data.creator.name) : "";
  const found = view.kind === "post" ? data?.posts.find(entry => entry.id === view.postId) : undefined;
  const post = view.kind === "post" ? found ?? (kept?.id === view.postId ? kept : undefined) : undefined;

  const act = async (action: "confirm" | "hide" | "undo", item: MyItem, postId: string) => {
    setBusy(action);
    const key = `${action}:${item.id}:${item.updatedAt}`, requestId = asked.current.get(key) ?? crypto.randomUUID();
    asked.current.set(key, requestId);
    try {
      const result = myItemResultSchema.parse(await mine.request(`/api/daily/mine/items/${item.id}`, { method: "PATCH", body: JSON.stringify({ action, updatedAt: item.updatedAt, requestId }) }));
      asked.current.delete(key);
      setKept(current => current?.id === postId ? { ...current, items: [...current.items.filter(entry => entry.id !== item.id), ...(result.item.isPublic ? [result.item] : [])] } : current);
      await mine.reload();
      setAt(0);
      // Long enough to read and reach: this is the one way back to a hidden item.
      if (action === "hide") {
        const id = showFanToast({ title: t("hidden"), duration: 8000, action: { label: t("undo"), onClick: () => { closeFanToast(id); void act("undo", result.item, postId); } } });
      }
      // An earlier failure may still be offering the same undo.
      if (action === "undo") closeFanToast();
    } catch (error) {
      // Nothing typed to keep: show the newest values.
      const stale = error instanceof GroupRequestError && (error.status === 409 || error.status === 404);
      if (stale) { asked.current.delete(key); await mine.reload(); }
      // A hidden item is no longer on screen, so an undo that failed is offered again.
      const again = action === "undo" && !stale ? { duration: 8000, action: { label: t("undo"), onClick: () => void act("undo", item, postId) } } : {};
      showFanToast({ title: t(stale ? "changedElsewhere" : "saveFailed"), tone: "error", ...again });
    } finally { setBusy(null); }
  };

  if (!post) {
    const posts = data?.posts.filter(entry => entry.state === chip) ?? [];
    const body = mine.failed ? <FanState kind="error" inline bodyTitle className={styles.centered} title={t("failed")} actions={<FanAction variant="neutral" size="sm" onClick={() => void mine.reload()}>{contentCopy(locale).retry}</FanAction>} />
      : !data ? <FanSkeletonRows rows={4} variant="post" />
      : <div data-my-list="">
        <div data-figma-node="141:1295 141:2116"><ChoiceChips label={t("mineTitle")} value={chip} onChange={setChip} options={[
          { key: "pending", label: t("chipPending", data.counts.pending), figmaNode: "141:1296 141:2117" }, { key: "empty", label: t("chipEmpty", data.counts.empty), figmaNode: "141:1298 141:2119" },
          { key: "done", label: t("chipDone", data.counts.done), figmaNode: "141:1300 141:2121" }]} /></div>
        {posts.length === 0 ? <FanState kind="empty" className={styles.centered} title={t(chip === "pending" ? "mineNone" : "mineListNone")} />
          : <ul className={styles.rows} data-figma-node="141:1302 141:2123">{posts.map((entry, order) => <li key={entry.id} data-row=""><FanListRow chevron figmaNode={order === 0 ? "141:1303 141:2124" : undefined} onClick={() => { setAt(0); setKept(entry); setView({ kind: "post", postId: entry.id }); }}>
            <PostLine post={entry} locale={locale} withKinds />
          </FanListRow></li>)}</ul>}
      </div>;
    return <Sheet onClose={onClose} locale={locale} parts={{ figmaNodes: sheetNodes.list, title: t("mineTitle"), body }} />;
  }

  const waiting = post.items.filter(item => !item.verifiedByCreator), confirmed = post.items.filter(item => item.verifiedByCreator);
  const item = waiting[Math.min(at, waiting.length - 1)];
  const index = Math.min(at, waiting.length - 1);
  const add = () => { setKept(post); setView({ kind: "form", postId: post.id, target: { noticeId: post.id, item: null } }); };
  const edit = (target: MyItem) => { setKept(post); setView({ kind: "form", postId: post.id, target: { noticeId: post.id, item: target } }); };
  const next = data?.posts.find(entry => entry.state === "pending" && entry.id !== post.id);
  const addAction = (variant: "text" | "neutral") => <FanAction figmaNode="141:3762 141:4215" variant={variant} fullWidth onClick={add} leadingIcon={<FanIcon icon={Plus} size={20} />}>{t("addTitle")}</FanAction>;

  const body = <div className={styles.post} data-my-post={post.state}>
    <div className={styles.postHead} data-figma-node="141:3726 141:4179"><PostLine post={post} locale={locale} /></div>
    {post.items.length === 0 && <FanState kind="empty" className={styles.centered} title={t("itemNone")} />}
    {confirmed.length > 0 && <ul className={styles.rows} data-figma-node="141:7380 141:7836">{confirmed.map(entry => <ItemLine key={entry.id} item={entry} locale={locale} name={name} onEdit={() => edit(entry)} />)}</ul>}
    {item && <section className={styles.check} aria-label={item.name} data-my-check={item.id}>
      <div className={styles.kindRow} data-figma-node="141:3733 141:4186">
        <FanText role="label" className={styles.kind}>{items(kindTitle[item.category])}</FanText>
        {waiting.length > 1 && <span className={styles.stepper}>
          <FanIconButton aria-label={items("prevItem")} aria-disabled={index === 0} onClick={() => setAt(Math.max(index - 1, 0))}><FanIcon icon={ChevronLeft} size={20} /></FanIconButton>
          <FanText role="label" aria-live="polite">{index + 1}/{waiting.length}</FanText>
          <FanIconButton aria-label={items("nextItem")} aria-disabled={index === waiting.length - 1} onClick={() => setAt(Math.min(index + 1, waiting.length - 1))}><FanIcon icon={ChevronRight} size={20} /></FanIconButton>
        </span>}
      </div>
      <div className={styles.itemTop} data-figma-node="141:3742 141:4195">{thumb(item, 96)}<ItemFacts item={item} locale={locale}><ItemSource item={item} locale={locale} creatorName={name} /></ItemFacts></div>
      <ItemDetails item={item} locale={locale} />
      {/* A note someone else wrote would show as the creator's, so they read it in the form first. */}
      <FanAction figmaNode="141:3754 141:4207" variant="primary" fullWidth className={styles.fill} loading={busy === "confirm"} disabled={busy !== null} onClick={() => item.comment ? edit(item) : void act("confirm", item, post.id)}>{t("confirm")}</FanAction>
      <div className={styles.answers} data-figma-node="141:3756 141:4209">
        <FanAction figmaNode="141:3757 141:4210" variant="neutral" disabled={busy !== null} onClick={() => edit(item)}>{t("editTitle")}</FanAction>
        <FanAction figmaNode="141:3759 141:4212" variant="neutral" loading={busy === "hide"} disabled={busy !== null} onClick={() => void act("hide", item, post.id)}>{t("reject")}</FanAction>
      </div>
    </section>}
    {!item && post.items.length > 0 && addAction("neutral")}
  </div>;

  return <Sheet onClose={onClose} locale={locale} parts={{
    figmaNodes: sheetNodes.post, title: t("checkTitle"), body, onBack: () => { setAt(0); setView({ kind: "list" }); },
    footer: item ? <div className={styles.footerAdd}>{addAction("text")}</div> : undefined,
    primary: post.items.length === 0 ? { label: t("addTitle"), onClick: add }
      : !item ? { label: t("nextPost"), onClick: () => { setAt(0); setKept(next ?? null); setView(next ? { kind: "post", postId: next.id } : { kind: "list" }); } } : undefined,
  }} />;
}
