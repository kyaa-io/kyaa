"use client";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor } from "@tiptap/react";
import { operatorEditor } from "@/i18n/catalogs/components__admin__operator-editor";
import Image from "@tiptap/extension-image";
import { Archive, Bold, ImagePlus, Italic, Link2, List, ListOrdered, Pin, Save, Underline as UnderlineIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { noticeMedia, noticePoster } from "../notice/notice-media";
import { noticeExtensions } from "../notice/tiptap-extensions";
import { NoticeBody } from "../notice/notice-body";
import { ContentAssetImage } from "@/features/content-safety/ui/content-asset";
import { isPrivateNoticeImage } from "@/server/notice/notice-domain";
import type { TiptapDocument } from "../../server/notice/notice-domain";
import type { AdminLocale } from "./operations-shell";
import { AdminListSearch, AdminPagination, useAdminPagination } from "./admin-pagination";
import { NoticeItemsEditor } from "./notice-items-editor";
import styles from "./notice-manager.module.css";

type Document = Record<string, unknown>;
type Category = string;
type Notice = {
  category?: Category;
  sourceTitle?: string;
  sourceName?: string;
  sourceUrl?: string;
  linkedGroupPageId?: string | null;
  id: string;
  slug: string;
  publicationStatus: "draft" | "published";
  pinned: boolean;
  postType: "notice" | "artist_post";
  visibility: "public" | "members";
  publishedAt: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
  revision: number;
  localizations: { ko: { title: string; body: Document }; en: { title: string; body: Document } };
};
const emptyDocument: Document = { type: "doc", content: [{ type: "paragraph" }] };

/** True when a body has no text, image or video: the editor's untouched state. */
function isEmptyBody(node: unknown): boolean {
  if (!node || typeof node !== "object") return true;
  const { type, text, content } = node as { type?: string; text?: string; content?: unknown[] };
  if (type === "noticeMedia" || type === "image") return false;
  if (typeof text === "string" && text.trim()) return false;
  return !Array.isArray(content) || content.every(isEmptyBody);
}

/** The address of a channel operator's new notice: made from the title's letters and numbers, with a time suffix so it never repeats. */
function makeSlug(title: string) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
  return `${base || "post"}-${Date.now().toString(36)}`;
}

function normalize(row: any): Notice {
  const rows = row.celebrity_notice_localizations ?? row.home_notice_localizations;
  const localizations = Array.isArray(rows) ? rows : [];
  const loc = (locale: "ko" | "en") => {
    const value = localizations.find((item: any) => item.locale === locale);
    return { title: value?.title ?? "", body: value?.body_json ?? emptyDocument };
  };
  return {
    id: row.id, slug: row.slug, publicationStatus: row.publication_status, pinned: row.pinned,
    postType: row.post_type ?? "notice", visibility: row.visibility ?? "public",
    publishedAt: row.published_at, archivedAt: row.archived_at, archiveReason: row.archive_reason,
    revision: row.revision, localizations: { ko: loc("ko"), en: loc("en") }, category: row.category ?? undefined, sourceTitle: row.source_title, sourceName: row.source_name, sourceUrl: row.source_url, linkedGroupPageId: row.creator_page_id ?? row.linked_group_page_id ?? null,
  };
}

/**
 * `endpoint` replaces `${apiBase}/${celebrityId}/notices` (attachments go to `${endpoint}/${id}/assets`).
 * `categories` shows a category field instead of post type and visibility and saves `category` (home notices).
 * `errorMessages` maps the route's `error` code to the message shown to the admin.
 * `linkable` shows an optional linked fan page field filled from the list response's `linkTargets` and saves `linkedGroupPageId`.
 */
export function NoticeManager({ celebrityId, celebrityName, role, locale, isBrand = false, apiBase = "/api/admin/celebrities", endpoint, categories, categoryLabels, errorMessages, linkable = false, channelOperator = false }: { celebrityId: string; celebrityName: string; role: string; locale: AdminLocale; isBrand?: boolean; apiBase?: string; endpoint?: string; categories?: readonly Category[]; categoryLabels?: Readonly<Record<Category, string>>; errorMessages?: Readonly<Record<string, string>>; channelOperator?: boolean; linkable?: boolean }) {
  const { getAccessToken } = usePrivy();
  const operatorChannelId = apiBase.startsWith("/api/operator/") ? celebrityId : undefined;
  const noticesUrl = endpoint ?? `${apiBase}/${celebrityId}/notices`;
  // A new notice starts with no category: preselecting the first one saved every notice as 안내 (FB-1129).
  const defaultCategory = categories ? ("" as Category) : undefined;
  const canEdit = role !== "viewer";
  const defaultPostType = channelOperator ? "artist_post" : "notice";
  const copy = operatorEditor[locale];
  const [query, setQuery] = useState("");
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [items, setItems] = useState<Notice[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [language, setLanguage] = useState<"ko" | "en">(operatorChannelId ? locale : "ko");
  const [slug, setSlug] = useState("");
  const [pinned, setPinned] = useState(false);
  const [postType, setPostType] = useState<Notice["postType"]>(defaultPostType);
  const [visibility, setVisibility] = useState<Notice["visibility"]>("public");
  const [category, setCategory] = useState<Category | undefined>(defaultCategory);
  const [linkTargets, setLinkTargets] = useState<{ id: string; name: string; slug: string }[]>([]);
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [linkedPageId, setLinkedPageId] = useState<string | null>(null);
  const [titles, setTitles] = useState({ ko: "", en: "" });
  const [bodies, setBodies] = useState<{ ko: Document; en: Document }>({ ko: emptyDocument, en: emptyDocument });
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [pending, setPending] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const pendingRef = useRef(false);
  const recoveryTargetRef = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pagination = useAdminPagination(items.filter(item => [item.slug, item.localizations.ko.title, item.localizations.en.title].join(" ").toLowerCase().includes(query.trim().toLowerCase())), query);
  const current = useMemo(() => items.find((item) => item.id === selectedId) ?? null, [items, selectedId]);
  const request = useCallback(async (method: string, body?: unknown) => {
    const token = await getAccessToken();
    if (!token) throw new Error("Missing access token");
    const response = await fetch(noticesUrl, {
      method,
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json", "x-correlation-id": crypto.randomUUID() },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((typeof payload.error === "string" ? errorMessages?.[payload.error] : undefined) ?? (operatorChannelId ? copy.request : payload.message ?? "Notice request failed"));
    return payload;
  }, [noticesUrl, getAccessToken, errorMessages, operatorChannelId, copy]);
  const load = useCallback(async () => {
    setListState("loading");
    try {
      const payload = await request("GET");
      setItems((payload.notices ?? []).map(normalize));
      if (linkable) setLinkTargets(payload.linkTargets ?? []);
      setListState("ready");
      return true;
    } catch (error) {
      setMessageIsError(true);
      setMessage(error instanceof Error ? error.message : "Notice load failed");
      setListState("error");
      return false;
    }
  }, [request, linkable]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!current) return;
    setSlug(current.slug); setPinned(current.pinned); setPostType(current.postType); setVisibility(current.visibility); setCategory(current.category ?? defaultCategory); setLinkedPageId(current.linkedGroupPageId ?? null);
    setSourceTitle(current.sourceTitle ?? ""); setSourceName(current.sourceName ?? ""); setSourceUrl(current.sourceUrl ?? "");
    setTitles({ ko: current.localizations.ko.title, en: current.localizations.en.title });
    setBodies({ ko: current.localizations.ko.body, en: current.localizations.en.body });
  }, [current, defaultCategory]);
  const extensions = useMemo(() => [...noticeExtensions.filter(extension => extension.name !== "image"), Image.extend({
    addNodeView() { return ReactNodeViewRenderer(({ node }) => <NodeViewWrapper>
      {isPrivateNoticeImage(node.attrs.src)
        ? <ContentAssetImage asset={{ id: node.attrs.src.slice("/api/content-assets/".length), width: 960, height: 640 }} locale={locale} alt={node.attrs.alt || ""} adminPreview operatorChannelId={operatorChannelId} />
        : <img src={node.attrs.src} alt={node.attrs.alt || ""} />}
    </NodeViewWrapper>); },
  }).configure({ inline: false, allowBase64: false })], [locale, operatorChannelId]);
  const editor = useEditor({
    extensions,
    content: bodies[language],
    immediatelyRender: false,
    editable: canEdit && !current?.archivedAt && current?.publicationStatus !== "published",
    onUpdate: ({ editor: active }) => setBodies((value) => ({ ...value, [language]: active.getJSON() })),
  }, [language, selectedId, canEdit, current?.archivedAt, current?.publicationStatus]);
  function addMedia() {
    const src = prompt(locale === "ko" ? "영상 주소" : "Video URL")?.trim();
    if (!src) return;
    const media = noticeMedia(src);
    if (!media) {
      if (/^https:\/\//i.test(src)) editor?.chain().focus().insertContent({ type: "paragraph", content: [{ type: "text", text: src, marks: [{ type: "link", attrs: { href: src } }] }] }).run();
      else { setMessageIsError(true); setMessage(locale === "ko" ? "HTTPS 주소를 입력하세요." : "Enter an HTTPS URL."); }
      return;
    }
    const poster = media.kind === "mp4" ? prompt(locale === "ko" ? "포스터 이미지 주소 (선택)" : "Poster URL (optional)")?.trim() : null;
    if (poster && !noticePoster(poster)) { setMessageIsError(true); setMessage(locale === "ko" ? "꺄 공개 이미지 주소를 입력하세요." : "Enter a public KYAA image URL."); return; }
    editor?.chain().focus().insertContent({ type: "noticeMedia", attrs: { src: media.src, poster: poster || null } }).run();
  }
  useEffect(() => {
    editor?.setEditable(canEdit && !pending && !needsRefresh && !current?.archivedAt && current?.publicationStatus !== "published");
  }, [canEdit, current?.archivedAt, current?.publicationStatus, editor, needsRefresh, pending]);
  useEffect(() => {
    if (editor && !editor.isDestroyed && JSON.stringify(editor.getJSON()) !== JSON.stringify(bodies[language])) {
      editor.commands.setContent(bodies[language]);
    }
  }, [bodies, editor, language]);

  const dirty = sourceTitle !== (current?.sourceTitle ?? "") || sourceName !== (current?.sourceName ?? "") || sourceUrl !== (current?.sourceUrl ?? "") || slug !== (current?.slug ?? "") || pinned !== (current?.pinned ?? false)
    || postType !== (current?.postType ?? defaultPostType) || visibility !== (current?.visibility ?? "public")
    || (categories ? category !== (current?.category ?? defaultCategory) : false)
    || (linkable ? linkedPageId !== (current?.linkedGroupPageId ?? null) : false)
    || (["ko", "en"] as const).some(value => titles[value] !== (current?.localizations[value].title ?? "")
      || JSON.stringify(bodies[value]) !== JSON.stringify(current?.localizations[value].body ?? emptyDocument));
  useEffect(() => {
    if (!dirty) return;
    const protectDraft = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [dirty]);
  function confirmDiscard() {
    return !dirty || window.confirm(locale === "ko" ? "저장하지 않은 내용이 있어요. 나갈까요?" : "You have unsaved changes. Discard them and continue?");
  }
  function reset() {
    if (!confirmDiscard()) return;
    setSourceTitle(""); setSourceName(""); setSourceUrl("");
    setSelectedId(null); setSlug(""); setPinned(false); setPostType(defaultPostType); setVisibility("public"); setCategory(defaultCategory); setLinkedPageId(null); setTitles({ ko: "", en: "" });
    setBodies({ ko: emptyDocument, en: emptyDocument }); setMessage("");
  }
  function beginOperation(label: string) {
    if (pendingRef.current || needsRefresh) return false;
    pendingRef.current = true;
    setPending(true);
    setMessageIsError(false);
    setMessage(label);
    return true;
  }
  function endOperation() {
    pendingRef.current = false;
    setPending(false);
  }
  async function save() {
    if (!beginOperation(locale === "ko" ? "공지를 저장하는 중입니다." : "Saving Notice.")) return;
    let postSucceeded = false;
    try {
      if (categories && !category) throw new Error(locale === "ko" ? "종류를 골라 주세요." : "Choose a category.");
      // A channel operator may write in one language: the empty one is filled with what they wrote.
      let saveSlug = slug;
      let saveTitles = titles;
      let saveBodies = bodies;
      if (operatorChannelId) {
        const filled = (own: string, other: string) => own.trim() ? own : other;
        if (!titles.ko.trim() && !titles.en.trim()) throw new Error(copy.title);
        if (isEmptyBody(bodies.ko) && isEmptyBody(bodies.en)) throw new Error(copy.body);
        saveTitles = { ko: filled(titles.ko, titles.en), en: filled(titles.en, titles.ko) };
        saveBodies = { ko: isEmptyBody(bodies.ko) ? bodies.en : bodies.ko, en: isEmptyBody(bodies.en) ? bodies.ko : bodies.en };
        if (!current) saveSlug = makeSlug(saveTitles.en);
      }
      const external = category === "news" && Boolean(sourceUrl || sourceName || sourceTitle);
      if (external) {
        if (!sourceTitle.trim() || !sourceName.trim() || !/^https:\/\//.test(sourceUrl)) throw new Error(locale === "ko" ? "기사 원제목, 매체명과 원문 주소를 입력해 주세요." : "Enter the original title, publisher and HTTPS article URL.");
        const excerpt = sourceTitle.slice(0, 160).replace(/[\uD800-\uDBFF]$/, "");
        saveTitles = { ko: excerpt, en: excerpt };
      }
      const result = await request("POST", {
        action: "save", id: current?.id, expectedRevision: current?.revision, slug: saveSlug, pinned,
        ...(categories ? { category } : { postType, visibility: isBrand ? "public" : visibility }),
        ...(linkable && category === "news" ? { news: { creatorPageId: linkedPageId, source: external ? { title: sourceTitle, name: sourceName, url: sourceUrl } : null } } : linkable ? { linkedGroupPageId: linkedPageId } : {}),
        localizations: {
          ko: { title: saveTitles.ko, body: saveBodies.ko },
          en: { title: saveTitles.en, body: saveBodies.en },
        },
      });
      postSucceeded = true;
      recoveryTargetRef.current = result.id;
      setNeedsRefresh(true);
      if (!(await load())) throw new Error(locale === "ko" ? "저장 후 공지를 다시 불러오지 못했습니다." : "Could not refresh after saving.");
      setSelectedId(result.id); recoveryTargetRef.current = null; setNeedsRefresh(false); setMessageIsError(false); setMessage(locale === "ko" ? "공지를 저장했습니다." : "Notice saved.");
    } catch (error) { setMessageIsError(true); setMessage(postSucceeded ? (locale === "ko" ? "저장했어요. 새로고침해 주세요." : "Saved. Please refresh.") : error instanceof Error ? error.message : "Save failed"); }
    finally { endOperation(); }
  }
  async function state(action: "publish" | "unpublish" | "archive") {
    if (!current) return;
    if (!beginOperation(locale === "ko" ? "공지 상태를 변경하는 중입니다." : "Updating Notice state.")) return;
    const reason = action === "archive" ? prompt(locale === "ko" ? "보관 사유를 10자 이상 적어 주세요." : "Enter an archive reason (10+ characters).") : undefined;
    if (action === "archive" && !reason) { endOperation(); setMessage(""); return; }
    let postSucceeded = false;
    try {
      await request("POST", { action, id: current.id, expectedRevision: current.revision, reason });
      postSucceeded = true;
      recoveryTargetRef.current = current.id;
      setNeedsRefresh(true);
      if (!(await load())) throw new Error(locale === "ko" ? "상태 변경 후 공지를 다시 불러오지 못했습니다." : "Could not refresh after updating state.");
      recoveryTargetRef.current = null; setNeedsRefresh(false); setMessageIsError(false); setMessage(locale === "ko" ? "공지 상태를 변경했습니다." : "Notice state updated.");
    } catch (error) { setMessageIsError(true); setMessage(postSucceeded ? (locale === "ko" ? "저장했어요. 새로고침해 주세요." : "Saved. Please refresh.") : error instanceof Error ? error.message : "State update failed"); }
    finally { endOperation(); }
  }
  async function upload(file: File) {
    if (!current) { setMessage(locale === "ko" ? "이미지를 추가하려면 공지를 먼저 저장하세요." : "Save the Notice before adding images."); return; }
    if (!beginOperation(locale === "ko" ? "이미지를 업로드하는 중입니다." : "Uploading image.")) return;
    try {
      if (operatorChannelId && file.size > 8 * 1024 * 1024) throw new Error(copy.size);
      if (operatorChannelId && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error(copy.type);
      const alt = prompt(locale === "ko" ? "이미지 설명을 적어 주세요." : "Enter image alt text.");
      if (!alt?.trim()) throw new Error(locale === "ko" ? "이미지 설명을 적어 주세요." : "Image alt text is required.");
      const token = await getAccessToken();
      if (!token) throw new Error(locale === "ko" ? "로그인이 필요합니다." : "Authentication required.");
      const data = new FormData(); data.set("file", file);
      const response = await fetch(`${noticesUrl}/${current.id}/assets`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "x-correlation-id": crypto.randomUUID() }, body: data,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(operatorChannelId ? (response.status === 413 ? copy.size : copy.upload) : payload.message ?? "Upload failed");
      editor?.chain().focus().setImage({ src: payload.url, alt: alt.trim() }).run();
      setMessageIsError(false); setMessage(locale === "ko" ? "이미지를 추가했습니다." : "Image added.");
    } catch (error) { setMessageIsError(true); setMessage(error instanceof Error ? error.message : "Upload failed"); }
    finally { endOperation(); }
  }
  async function recoverLatest() {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setMessageIsError(false);
    setMessage(locale === "ko" ? "최신 상태를 불러오는 중입니다." : "Loading latest state.");
    try {
      if (!(await load())) return;
      if (recoveryTargetRef.current) setSelectedId(recoveryTargetRef.current);
      recoveryTargetRef.current = null;
      setNeedsRefresh(false);
      setMessage(locale === "ko" ? "최신 상태를 불러왔습니다." : "Latest state loaded.");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }
  function addLink() {
    const href = prompt("https://");
    if (!href) return;
    try {
      const url = new URL(href);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error();
      editor?.chain().focus().extendMarkRange("link").setLink({ href: url.toString() }).run();
    } catch {
      setMessage(locale === "ko" ? "HTTPS 링크만 사용할 수 있습니다." : "Only HTTPS links are allowed.");
    }
  }
  const interactionLocked = pending || needsRefresh;
  const toolbarDisabled = interactionLocked || !editor?.isEditable;

  return <section className={styles.manager} aria-labelledby="notice-manager-title">
    <header><div>{!operatorChannelId && <p>{locale === "ko" ? "홈 공지" : "Notice management"}</p>}<h2 id="notice-manager-title">{celebrityName} {locale === "ko" ? "공지" : "Notices"}</h2></div>{canEdit && <button type="button" disabled={interactionLocked} onClick={reset}>{locale === "ko" ? "새 공지" : "New Notice"}</button>}</header>
    <div className={styles.layout}>
      <div className={styles.list}><AdminListSearch value={query} onChange={setQuery} locale={locale} disabled={interactionLocked} />
        {listState === "loading" && !pending && <p role="status">{locale === "ko" ? "공지를 불러오는 중입니다." : "Loading notices."}</p>}
        {listState === "error" && <button type="button" disabled={interactionLocked} onClick={() => void load()}>{locale === "ko" ? "다시 시도" : "Retry"}</button>}
        {listState === "ready" && pagination.total === 0 && <p>{locale === "ko" ? "공지가 없습니다." : "No notices found."}</p>}
        {listState === "ready" && pagination.items.map((item) => <button type="button" key={item.id} disabled={interactionLocked} aria-pressed={selectedId === item.id} onClick={() => { if (item.id !== selectedId && confirmDiscard()) setSelectedId(item.id); }}><strong>{item.localizations[locale].title || item.slug}</strong><span>{item.archivedAt ? (locale === "ko" ? "보관됨" : "Archived") : item.publicationStatus === "published" ? (locale === "ko" ? "공개됨" : "Published") : (locale === "ko" ? "초안" : "Draft")} · {locale === "ko" ? `수정 ${item.revision}` : `Revision ${item.revision}`}</span></button>)}{listState === "ready" && <AdminPagination {...pagination} locale={locale} disabled={interactionLocked} />}</div>
      <div className={styles.editor}>
        <div className={styles.language}><button type="button" disabled={interactionLocked} aria-pressed={language === "ko"} onClick={() => setLanguage("ko")}>KO</button><button type="button" disabled={interactionLocked} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button></div>
        <div className={styles.fields}>{!operatorChannelId && <label><span>{locale === "ko" ? "주소" : "URL name"}</span><input disabled={!canEdit || interactionLocked || !!current?.archivedAt || current?.publicationStatus === "published"} value={slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" onChange={(event) => setSlug(event.target.value)} /></label>}<label><span>{locale === "ko" ? "제목" : "Title"}</span><input disabled={!canEdit || interactionLocked || !!current?.archivedAt || current?.publicationStatus === "published"} value={titles[language]} onChange={(event) => setTitles((value) => ({ ...value, [language]: event.target.value }))} /></label><label className={styles.pin}><input type="checkbox" disabled={!canEdit || interactionLocked || !!current?.archivedAt || current?.publicationStatus === "published"} checked={pinned} onChange={(event) => setPinned(event.target.checked)} /><Pin />{locale === "ko" ? "상단 고정" : "Pin Notice"}</label></div>
        {categories ? <div className={styles.fields}>
          <label><span>{locale === "ko" ? "종류" : "Category"}</span><select disabled={toolbarDisabled} value={category} onChange={event => {
            if (category === "news" || event.target.value === "news") setLinkedPageId(null);
            setCategory(event.target.value);
          }}>{!category && <option value="" disabled>{locale === "ko" ? "선택" : "Choose"}</option>}{categories.map(value => <option key={value} value={value}>{categoryLabels?.[value] ?? value}</option>)}</select></label>
          {category === "news" && <>
            <label>{locale === "ko" ? "기사 원제목" : "Original article title"}<input disabled={toolbarDisabled} value={sourceTitle} onChange={event => setSourceTitle(event.target.value)} /></label>
            <label>{locale === "ko" ? "매체명" : "Publisher"}<input disabled={toolbarDisabled} value={sourceName} onChange={event => setSourceName(event.target.value)} /></label>
            <label>{locale === "ko" ? "원문 주소" : "Original article URL"}<input type="url" disabled={toolbarDisabled} value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} /></label>
          </>}
          {linkable && <label><span>{category === "news" ? (locale === "ko" ? "관련 크리에이터" : "Related creator") : (locale === "ko" ? "연결할 팬페이지" : "Linked fan page")}</span><select disabled={toolbarDisabled} value={linkedPageId ?? ""} onChange={event => setLinkedPageId(event.target.value || null)}>
            <option value="">{locale === "ko" ? "연결 안 함(공지 상세로 이동)" : "None (opens the notice)"}</option>
            {linkedPageId && !linkTargets.some(target => target.id === linkedPageId) && <option value={linkedPageId}>{locale === "ko" ? "지금 연결할 수 없는 팬페이지" : "Fan page not linkable now"}</option>}
            {linkTargets.map(target => <option key={target.id} value={target.id}>{target.name} (/{target.slug})</option>)}
          </select></label>}
        </div> : <div className={styles.fields}>
          <label><span>{locale === "ko" ? "글 종류" : "Post type"}</span><select disabled={toolbarDisabled} value={postType} onChange={event => setPostType(event.target.value as Notice["postType"])}><option value="notice">{locale === "ko" ? "공지" : "Notice"}</option><option value="artist_post">{isBrand ? locale === "ko" ? "브랜드 소식" : "Brand update" : locale === "ko" ? "아티스트 글" : "Artist post"}</option></select></label>
          <label><span>{locale === "ko" ? "공개 범위" : "Visibility"}</span><select disabled={toolbarDisabled} value={isBrand ? "public" : visibility} onChange={event => setVisibility(event.target.value as Notice["visibility"])}><option value="public">{locale === "ko" ? "전체 공개" : "Public"}</option>{!isBrand && <option value="members">{locale === "ko" ? "회원 공개" : "Members only"}</option>}</select></label>
        </div>}
        <div className={styles.toolbar} aria-label={locale === "ko" ? "본문 형식" : "Body formatting"}>
          <button type="button" disabled={toolbarDisabled} onClick={() => editor?.chain().focus().toggleBold().run()} aria-label="Bold"><Bold /></button>
          <button type="button" disabled={toolbarDisabled} onClick={() => editor?.chain().focus().toggleItalic().run()} aria-label="Italic"><Italic /></button>
          <button type="button" disabled={toolbarDisabled} onClick={() => editor?.chain().focus().toggleUnderline().run()} aria-label="Underline"><UnderlineIcon /></button>
          <button type="button" disabled={toolbarDisabled} onClick={() => editor?.chain().focus().toggleBulletList().run()} aria-label="Bullet list"><List /></button>
          <button type="button" disabled={toolbarDisabled} onClick={() => editor?.chain().focus().toggleOrderedList().run()} aria-label="Ordered list"><ListOrdered /></button>
          <button type="button" disabled={toolbarDisabled} onClick={addLink} aria-label="Link"><Link2 /></button>
          <button type="button" disabled={toolbarDisabled} onClick={() => fileRef.current?.click()} aria-label={locale === "ko" ? "이미지 업로드" : "Upload image"}><ImagePlus /></button>
          <FanAction variant="text" size="sm" className={styles.videoButton} disabled={toolbarDisabled} onClick={addMedia}>{locale === "ko" ? "영상" : "Video"}</FanAction>
          <input ref={fileRef} hidden disabled={interactionLocked} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ""; }} />
        </div>
        <EditorContent editor={editor} className={styles.body} />
        <section className={styles.preview} aria-labelledby="notice-preview-title">
          <h3 id="notice-preview-title">{locale === "ko" ? "미리보기" : "Public preview"}</h3>
          <h4>{(category === "news" && sourceTitle) || titles[language] || (language === "ko" ? "공지 제목" : "Notice title")}</h4>
          {category === "news" && sourceUrl ? <p>{sourceName} · {sourceUrl}</p> : <NoticeBody document={bodies[language] as TiptapDocument} locale={language} adminPreview operatorChannelId={operatorChannelId} />}
        </section>
        {/* Official posts of a creator channel (admin only): what the creator wore, ate, used, visited. A new, unsaved post has no id yet. */}
        {current && current.postType === "artist_post" && !operatorChannelId && !categories && <NoticeItemsEditor celebrityName={celebrityName} celebrityId={celebrityId} noticeId={current.id} apiBase={apiBase} canEdit={canEdit && !current.archivedAt} locale={locale === "ko" ? "ko" : "en"} getAccessToken={getAccessToken} />}
        {message && <p role={messageIsError ? "alert" : "status"} className={styles.message}>{message}</p>}
        <div className={styles.actions}>{needsRefresh && <button type="button" disabled={pending} onClick={() => void recoverLatest()}>{locale === "ko" ? "최신 상태 불러오기" : "Load latest state"}</button>}{canEdit && !current?.archivedAt && current?.publicationStatus !== "published" && <button type="button" disabled={interactionLocked} onClick={() => void save()}><Save />{pending ? (locale === "ko" ? "처리 중" : "Processing") : (locale === "ko" ? "저장" : "Save")}</button>}{canEdit && current && !current.archivedAt && <button type="button" disabled={interactionLocked} onClick={() => void state(current.publicationStatus === "published" ? "unpublish" : "publish")}>{current.publicationStatus === "published" ? (locale === "ko" ? "공개 중지" : "Unpublish") : (locale === "ko" ? "공개" : "Publish")}</button>}{canEdit && current && !current.archivedAt && <button type="button" disabled={interactionLocked} onClick={() => void state("archive")}><Archive />{locale === "ko" ? "보관" : "Archive"}</button>}</div>
      </div>
    </div>
  </section>;
}
