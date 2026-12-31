"use client";
import { useCallback, useEffect, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { adminItemInputSchema, adminItemsSchema, ITEM_CATEGORIES, MAX_ITEMS_PER_POST, type ItemCategory } from "@/features/post-items/domain/post-items";
import { noticeItemsEditorCopy } from "@/i18n/catalogs/components__admin__notice-items-editor";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import styles from "./notice-items-editor.module.css";

type Draft = {
  key: string; id?: string; category: ItemCategory; brand: string; name: string; priceBand: string; linkUrl: string; imageUrl: string; imageSourceUrl: string; comment: string;
  region: string; address: string; hours: string; accessNote: string; lat: string; lng: string;
  sourceKind: "ai" | "creator"; isPublic: boolean; isAd: boolean; creatorConfirmed: boolean; creatorConfirmedNote: string;
};
const blank = (): Draft => ({ key: crypto.randomUUID(), sourceKind: "ai", category: "fashion", brand: "", name: "", priceBand: "", linkUrl: "", imageUrl: "", imageSourceUrl: "", comment: "", region: "", address: "", hours: "", accessNote: "", lat: "", lng: "", isPublic: false, isAd: false, creatorConfirmed: false, creatorConfirmedNote: "" });
const toNumber = (value: string) => value.trim() === "" ? null : Number(value);
const placeFields = { region: "", address: "", hours: "", accessNote: "", lat: "", lng: "" } as const;
const toInput = ({ key: _key, ...item }: Draft) => ({ ...item, lat: toNumber(item.lat), lng: toNumber(item.lng) });
/** The first row the server would refuse, found with the same schema before anything is sent. */
function firstProblem(drafts: readonly Draft[]): { row: number; field: "name" | "linkUrl" | "imageUrl" | "imageSourceUrl" | "coordinates" | "creatorConfirmedNote" | "isPublic" | "other" } | null {
  for (const [index, draft] of drafts.entries()) {
    const result = adminItemInputSchema.safeParse(toInput(draft));
    if (result.success) continue;
    const path = result.error.issues[0]?.path[0];
    const field = path === "name" || path === "linkUrl" || path === "imageUrl" || path === "imageSourceUrl" || path === "creatorConfirmedNote" || path === "isPublic" ? path : path === "lat" || path === "lng" ? "coordinates" : "other";
    return { row: index + 1, field };
  }
  return null;
}

/** The items of one official post (what the creator wore, ate, used, visited), saved apart from the post text.
 * A row is public only after publication review. A row left out of the list on save is removed. */
export function NoticeItemsEditor({ celebrityName, celebrityId, noticeId, apiBase, canEdit, locale, getAccessToken }: { celebrityName: string; celebrityId: string; noticeId: string; apiBase: string; canEdit: boolean; locale: "ko" | "en"; getAccessToken: () => Promise<string | null> }) {
  const t = noticeItemsEditorCopy(locale);
  const url = `${apiBase}/${celebrityId}/notices/${noticeId}/items?images=1&source=1`;
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const request = useCallback(async (method: "GET" | "PUT", body?: unknown) => {
    const token = await getAccessToken();
    if (!token) throw new Error("Missing access token");
    const response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json", "x-correlation-id": crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    if (!response.ok) throw new Error(String(response.status));
    return adminItemsSchema.parse(await response.json());
  }, [url, getAccessToken]);
  const fromServer = (items: ReturnType<typeof adminItemsSchema.parse>["items"]): Draft[] => items.map(item => ({
    sourceKind: item.sourceKind ?? "ai", key: item.id, id: item.id, category: item.category, brand: item.brand ?? "", name: item.name, priceBand: item.priceBand ?? "", linkUrl: item.linkUrl ?? "", imageUrl: item.imageUrl ?? "", imageSourceUrl: item.imageSourceUrl ?? "", comment: item.comment ?? "",
    region: item.region ?? "", address: item.address ?? "", hours: item.hours ?? "", accessNote: item.accessNote ?? "", lat: item.lat === null ? "" : String(item.lat), lng: item.lng === null ? "" : String(item.lng),
    isPublic: item.isPublic, isAd: item.isAd, creatorConfirmed: item.creatorConfirmed, creatorConfirmedNote: item.creatorConfirmedNote ?? "",
  }));
  useEffect(() => {
    let current = true;
    setState("loading"); setMessage(null);
    request("GET").then(data => { if (current) { setDrafts(fromServer(data.items)); setState("ready"); } }, () => { if (current) setState("error"); });
    return () => { current = false; };
  }, [request]);
  const patch = (key: string, change: Partial<Draft>) => setDrafts(list => list.map(item => {
    if (item.key !== key) return item;
    const identityChanged = "category" in change || "name" in change || "brand" in change;
    return { ...item, ...change, ...(identityChanged ? { sourceKind: "ai" as const, creatorConfirmedNote: "" } : {}),
      ...(change.creatorConfirmed === false ? { isPublic: false } : {}) };
  }));
  const move = (index: number, by: -1 | 1) => setDrafts(list => { const next = [...list], target = index + by; if (target < 0 || target >= next.length) return list; [next[index], next[target]] = [next[target], next[index]]; return next; });
  const save = async () => {
    const problem = firstProblem(drafts);
    if (problem) { setMessage({ error: true, text: t("itemNumber").replace("{n}", String(problem.row)) + t(`problem_${problem.field}`) }); return; }
    setSaving(true); setMessage(null);
    try {
      const data = await request("PUT", { items: drafts.map(toInput) });
      setDrafts(fromServer(data.items));
      setMessage({ error: false, text: t("saved") });
    } catch { setMessage({ error: true, text: t("saveFailed") }); }
    finally { setSaving(false); }
  };
  const label = { fashion: t("fashion"), food: t("food"), beauty: t("beauty"), place: t("place") };
  return <section className={styles.editor} aria-labelledby="notice-items-title" data-notice-items-editor="">
    <FanHeading as="h3" id="notice-items-title">{t("title")}</FanHeading>
    {state === "loading" && <div aria-busy="true"><FanSkeletonStatus locale={locale} /><FanSkeleton shape="block" height={96} /></div>}
    {state === "error" && <p role="alert">{t("loadFailed")}</p>}
    {state === "ready" && <>
      {drafts.length === 0 && <p>{t("empty")}</p>}
      <ol className={styles.list}>
        {drafts.map((item, index) => <li key={item.key} className={styles.row}>
          <div className={styles.head}>
            <strong>{index + 1}. {label[item.category]}{item.name.trim() && ` · ${item.name.trim()}`}</strong>
            <span>{item.isPublic ? t("public") : t("private")}{item.isAd && ` · ${t("ad")}`}</span>
            {canEdit && <div className={styles.rowActions}>
              <FanAction variant="neutral" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>{t("up")}</FanAction>
              <FanAction variant="neutral" size="sm" disabled={index === drafts.length - 1} onClick={() => move(index, 1)}>{t("down")}</FanAction>
              <FanAction variant="neutral" size="sm" onClick={() => setDrafts(list => list.filter(entry => entry.key !== item.key))}>{t("remove")}</FanAction>
            </div>}
          </div>
          <div className={styles.grid}>
            <label><span>{t("kind")}</span><select disabled={!canEdit} value={item.category} onChange={event => patch(item.key, { category: event.target.value as ItemCategory, ...(event.target.value === "place" ? {} : placeFields) })}>{ITEM_CATEGORIES.map(value => <option key={value} value={value}>{label[value]}</option>)}</select></label>
            <label><span>{item.category === "place" ? t("placeName") : t("productName")}</span><input disabled={!canEdit} required maxLength={120} value={item.name} onChange={event => patch(item.key, { name: event.target.value })} /></label>
            <label><span>{t("brand")}</span><input disabled={!canEdit} maxLength={80} value={item.brand} onChange={event => patch(item.key, { brand: event.target.value })} /></label>
            <label><span>{t("price")}</span><input disabled={!canEdit} maxLength={40} value={item.priceBand} onChange={event => patch(item.key, { priceBand: event.target.value })} /></label>
            <label><span>{t("link")}</span><input disabled={!canEdit} type="url" maxLength={500} value={item.linkUrl} onChange={event => patch(item.key, { linkUrl: event.target.value })} /></label>
            <label><span>{t("image")}</span><input disabled={!canEdit} type="url" maxLength={500} value={item.imageUrl} onChange={event => patch(item.key, { imageUrl: event.target.value })} /></label>
            <label><span>{t("imageSource")}</span><input disabled={!canEdit} type="url" maxLength={500} value={item.imageSourceUrl} onChange={event => patch(item.key, { imageSourceUrl: event.target.value })} /></label>
            <label><span>{t("note")}</span><input disabled={!canEdit} maxLength={300} value={item.comment} onChange={event => patch(item.key, { comment: event.target.value })} /></label>
            <label><span>{t("source")}</span><select disabled={!canEdit} value={item.sourceKind} onChange={event => patch(item.key, { sourceKind: event.target.value as Draft["sourceKind"] })}>
              <option value="ai">{t("ai")}</option>
              <option value="creator">{t("creator").replace("{name}", celebrityName)}</option>
            </select></label>
            {item.category === "place" && <>
              <label><span>{t("area")}</span><input disabled={!canEdit} maxLength={40} value={item.region} onChange={event => patch(item.key, { region: event.target.value })} /></label>
              <label><span>{t("address")}</span><input disabled={!canEdit} maxLength={160} value={item.address} onChange={event => patch(item.key, { address: event.target.value })} /></label>
              <label><span>{t("hours")}</span><input disabled={!canEdit} maxLength={120} value={item.hours} onChange={event => patch(item.key, { hours: event.target.value })} /></label>
              <label><span>{t("access")}</span><input disabled={!canEdit} maxLength={160} value={item.accessNote} onChange={event => patch(item.key, { accessNote: event.target.value })} /></label>
              <label><span>{t("lat")}</span><input disabled={!canEdit} inputMode="decimal" value={item.lat} onChange={event => patch(item.key, { lat: event.target.value })} /></label>
              <label><span>{t("lng")}</span><input disabled={!canEdit} inputMode="decimal" value={item.lng} onChange={event => patch(item.key, { lng: event.target.value })} /></label>
            </>}
          </div>
          <div className={styles.flags}>
            <label className={styles.check}><input type="checkbox" disabled={!canEdit} checked={item.creatorConfirmed} onChange={event => patch(item.key, { creatorConfirmed: event.target.checked })} />{t("confirmed")}</label>
            {(item.creatorConfirmed || item.sourceKind === "creator") && <label className={styles.note}><span>{t(item.sourceKind === "creator" ? "evidence" : "confirmNote")}</span><input required={item.sourceKind === "creator"} disabled={!canEdit} maxLength={200} value={item.creatorConfirmedNote} onChange={event => patch(item.key, { creatorConfirmedNote: event.target.value })} /></label>}
            <label className={styles.check}><input type="checkbox" disabled={!canEdit || !item.creatorConfirmed} checked={item.isPublic} onChange={event => patch(item.key, { isPublic: event.target.checked })} />{t("public")}</label>
            <label className={styles.check}><input type="checkbox" disabled={!canEdit} checked={item.isAd} onChange={event => patch(item.key, { isAd: event.target.checked })} />{t("ad")}</label>
          </div>
        </li>)}
      </ol>
      {message && <p role={message.error ? "alert" : "status"}>{message.text}</p>}
      {canEdit && <div className={styles.actions}>
        <FanAction variant="neutral" disabled={drafts.length >= MAX_ITEMS_PER_POST} onClick={() => setDrafts(list => [...list, blank()])}>{t("add")}</FanAction>
        <FanAction variant="primary" loading={saving} onClick={() => void save()}>{t("save")}</FanAction>
      </div>}
    </>}
  </section>;
}
